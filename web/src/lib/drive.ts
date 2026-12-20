import crypto from "node:crypto";
import { getDb } from "./db";
import { deleteBlob } from "./storage";

export type ResourceType = "file" | "folder";
export type SharePermission = "viewer" | "editor";

export async function logActivity(
  userId: string,
  action: string,
  resourceType: ResourceType,
  resourceId: string,
  resourceName: string,
  details?: string
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO activity_logs (id, user_id, action, resource_type, resource_id, resource_name, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      userId,
      action,
      resourceType,
      resourceId,
      resourceName,
      details ?? null,
      new Date().toISOString(),
    ]
  );
}

export async function logSystemEvent(
  userId: string,
  event: string,
  message: string,
  level: "info" | "warn" | "error" = "info"
): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO system_logs (id, user_id, level, event, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), userId, level, event, message, new Date().toISOString()]
  );
}

export async function getUserStorageUsage(
  userId: string
): Promise<{ usedBytes: number; quotaBytes: number; fileCount: number }> {
  const db = await getDb();
  await expirePlan(userId);
  const row = await db.queryOne<{usedbytes:number;filecount:number;storage_quota_bytes:number}>(
    `SELECT u.storage_quota_bytes, COALESCE(SUM(f.size_bytes),0)+(SELECT COALESCE(SUM(bytes),0) FROM drive_vault WHERE owner=u.id) AS usedbytes, COUNT(f.id) AS filecount
      FROM users u LEFT JOIN files f ON f.owner_id=u.id WHERE u.id=? GROUP BY u.id,u.storage_quota_bytes`,
    [userId]
  );
  return {
    usedBytes: Number(row?.usedbytes ?? 0),
    quotaBytes: Number(row?.storage_quota_bytes ?? 5 * 1024 * 1024 * 1024),
    fileCount: Number(row?.filecount ?? 0),
  };
}

export async function getFolderAccess(
  userId: string,
  folderId: string
): Promise<"owner" | SharePermission | null> {
  const db = await getDb();
  let currentId: string | null = folderId;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder:
      | {
          id: string;
          owner_id: string;
          parent_id: string | null;
          trashed_at: string | null;
        }
      | undefined = await db.queryOne(
      "SELECT id, owner_id, parent_id, trashed_at FROM folders WHERE id = ?",
      [currentId]
    );

    if (!folder) return null;
    if (folder.owner_id === userId) return "owner";

    if (!folder.trashed_at) {
      const directShare = await db.queryOne<{ permission: SharePermission }>(
        `SELECT permission FROM item_shares
         WHERE resource_type = 'folder' AND resource_id = ? AND shared_with_user_id = ?`,
        [folder.id, userId]
      );
      if (directShare) return directShare.permission;
    }

    currentId = folder.parent_id;
  }

  return null;
}

export async function getFileAccess(
  userId: string,
  fileId: string
): Promise<"owner" | SharePermission | null> {
  const db = await getDb();
  const file = await db.queryOne<{
    id: string;
    owner_id: string;
    folder_id: string | null;
    trashed_at: string | null;
  }>("SELECT id, owner_id, folder_id, trashed_at FROM files WHERE id = ?", [fileId]);
  if (!file) return null;
  if (file.owner_id === userId) return "owner";
  if (file.trashed_at) return null;

  const directShare = await db.queryOne<{ permission: SharePermission }>(
    `SELECT permission FROM item_shares
     WHERE resource_type = 'file' AND resource_id = ? AND shared_with_user_id = ?`,
    [file.id, userId]
  );
  if (directShare) return directShare.permission;

  if (file.folder_id) {
    return getFolderAccess(userId, file.folder_id);
  }
  return null;
}

export async function getBreadcrumbs(
  userId: string,
  folderId: string | null
): Promise<Array<{ id: string; name: string }>> {
  if (!folderId) return [];
  const db = await getDb();
  const rows = await db.queryAll<{id:string;name:string;parent_id:string|null;granted:number}>(
    `WITH RECURSIVE ancestors(id,name,parent_id,owner_id,trashed_at) AS (
      SELECT id,name,parent_id,owner_id,trashed_at FROM folders WHERE id=?
      UNION
      SELECT p.id,p.name,p.parent_id,p.owner_id,p.trashed_at
      FROM folders p JOIN ancestors a ON a.parent_id=p.id
    )
    SELECT a.id,a.name,a.parent_id,CASE WHEN a.owner_id=? OR
      (a.trashed_at IS NULL AND EXISTS (
        SELECT 1 FROM item_shares s WHERE s.resource_type='folder'
        AND s.resource_id=a.id AND s.shared_with_user_id=?
      )) THEN 1 ELSE 0 END AS granted FROM ancestors a`,
    [folderId,userId,userId]
  );
  const byId=new Map(rows.map(row=>[row.id,row]));
  const chain: Array<{id:string;name:string}>=[];
  let cursor:string|null=folderId;
  let visible=0;
  while(cursor){
    const row=byId.get(cursor);
    if(!row)break;
    byId.delete(cursor);
    chain.push({id:row.id,name:row.name});
    if(row.granted)visible=chain.length;
    cursor=row.parent_id;
  }
  return chain.slice(0,visible).reverse();
}

export async function collectDescendantFolderIds(rootFolderId: string): Promise<string[]> {
  const db = await getDb();
  const ids: string[] = [rootFolderId];
  const seen = new Set(ids);
  const queue: string[] = [rootFolderId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const children = await db.queryAll<{ id: string }>("SELECT id FROM folders WHERE parent_id = ?", [curr]);
    for (const child of children) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      ids.push(child.id);
      queue.push(child.id);
    }
  }
  return ids;
}

export async function permanentlyDeleteFolderTree(folderId: string, ownerId: string) {
  const db = await getDb();
  const allFolderIds = await collectDescendantFolderIds(folderId);
  const placeholders = allFolderIds.map(() => "?").join(",");

  const owned = await db.queryAll<{id:string}>(
    `SELECT id FROM folders WHERE owner_id = ? AND id IN (${placeholders})`, [ownerId,...allFolderIds]
  );
  if (owned.length !== allFolderIds.length) throw Error("Folder ownership changed");
  const files = await db.queryAll<{ id: string; storage_key: string; owner_id:string }>(
    `SELECT id, storage_key, owner_id FROM files WHERE folder_id IN (${placeholders})`,
    allFolderIds
  );

  if (files.some(f => f.owner_id !== ownerId)) throw Error("Mixed ownership");
  for (const file of files) {
    await deleteBlob(file.storage_key, true);
    await db.execute("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?", [file.id]);
    await db.execute("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?", [file.id]);
  }

  for (const fid of allFolderIds) {
    await db.execute("DELETE FROM share_links WHERE resource_type = 'folder' AND resource_id = ?", [fid]);
    await db.execute("DELETE FROM item_shares WHERE resource_type = 'folder' AND resource_id = ?", [fid]);
  }

  await db.execute(`DELETE FROM files WHERE folder_id IN (${placeholders})`, allFolderIds);
  for (const id of [...allFolderIds].reverse()) {
    const deleted = await db.queryOne("DELETE FROM folders WHERE id = ? AND owner_id = ? RETURNING id", [id,ownerId]);
    if (!deleted) throw Error("Folder deletion not confirmed");
  }
  if (await db.queryOne(`SELECT id FROM folders WHERE id IN (${placeholders}) LIMIT 1`,allFolderIds)) {
    throw Error("Folder still present");
  }
  return {folders:allFolderIds,files:files.map(f=>f.id)};
}

export async function ensureNestedFolder(
  ownerId: string,
  rootParentId: string | null,
  dirSegments: string[],
  cache: Map<string, string>
): Promise<string | null> {
  if (dirSegments.length === 0) return rootParentId;
  const db = await getDb();
  let currentParentId = rootParentId;

  for (const segment of dirSegments) {
    const cleanSegment = segment.trim();
    if (!cleanSegment || cleanSegment === "." || cleanSegment === "..") continue;

    const cacheKey = `${currentParentId ?? "root"}::${cleanSegment}`;
    const cachedId = cache.get(cacheKey);
    if (cachedId) {
      currentParentId = cachedId;
      continue;
    }

    const existing = currentParentId
      ? await db.queryOne<{ id: string }>(
          "SELECT id FROM folders WHERE owner_id = ? AND parent_id = ? AND name = ? AND trashed_at IS NULL",
          [ownerId, currentParentId, cleanSegment]
        )
      : await db.queryOne<{ id: string }>(
          "SELECT id FROM folders WHERE owner_id = ? AND parent_id IS NULL AND name = ? AND trashed_at IS NULL",
          [ownerId, cleanSegment]
        );

    if (existing) {
      cache.set(cacheKey, existing.id);
      currentParentId = existing.id;
      continue;
    }

    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO folders (id, owner_id, parent_id, name, is_starred, trashed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, NULL, ?, ?)`,
      [newId, ownerId, currentParentId, cleanSegment, now, now]
    );

    cache.set(cacheKey, newId);
    currentParentId = newId;
  }

  return currentParentId;
}

export async function recordUpload(owner:string,id:string,name:string,folder:string|null,hash:string,size:number) {
  const db=await getDb();
  const prior=await db.queryOne<{version:number}>("SELECT MAX(version) AS version FROM files WHERE owner_id=? AND id<>? AND name=? AND COALESCE(folder_id,'')=? AND trashed_at IS NULL",[owner,id,name,folder??""]);
  if(prior?.version){
    const version=Number(prior.version)+1;
    await db.execute("UPDATE files SET version=? WHERE id=? AND owner_id=?",[version,id,owner]);
    await logSystemEvent(owner,"version",name+" · version "+version+" saved. Earlier uploads remain in the folder.");
  }
  if(!/^[a-f0-9]{64}$/i.test(hash))return;
  const match=await db.queryOne<{name:string}>("SELECT name FROM files WHERE owner_id=? AND id<>? AND sha256=? AND size_bytes=? AND trashed_at IS NULL LIMIT 1",[owner,id,hash,size]);
  if(match)await logSystemEvent(owner,"duplicate",name+" matches "+match.name+". Both copies kept.");
}

export async function expirePlan(id:string){
  const db=await getDb();
  const expired=await db.queryOne("UPDATE users SET storage_quota_bytes=(SELECT base_bytes FROM drive_limits WHERE id=?) WHERE id=? AND EXISTS(SELECT 1 FROM drive_limits WHERE id=? AND until_ms<=? AND temporary_bytes=users.storage_quota_bytes) RETURNING id",[id,id,id,Date.now()]);
  if(expired){
    await db.execute("UPDATE drive_limits SET until_ms=NULL WHERE id=? AND until_ms<=?",[id,Date.now()]);
    await logSystemEvent(id,"storage","Temporary quota expired. Your files are preserved.");
  }
}
