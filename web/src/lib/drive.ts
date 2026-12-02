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
  const usage = await db.queryOne<{ usedbytes?: number; usedBytes?: number; filecount?: number; fileCount?: number }>(
    "SELECT COALESCE(SUM(size_bytes), 0) as usedbytes, COUNT(*) as filecount FROM files WHERE owner_id = ?",
    [userId]
  );
  const user = await db.queryOne<{ storage_quota_bytes: number }>(
    "SELECT storage_quota_bytes FROM users WHERE id = ?",
    [userId]
  );
  return {
    usedBytes: Number(usage?.usedbytes ?? usage?.usedBytes ?? 0),
    quotaBytes: Number(user?.storage_quota_bytes ?? 5 * 1024 * 1024 * 1024),
    fileCount: Number(usage?.filecount ?? usage?.fileCount ?? 0),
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
  const chain: Array<{ id: string; name: string }> = [];
  let currentId: string | null = folderId;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder: { id: string; name: string; parent_id: string | null } | undefined =
      await db.queryOne("SELECT id, name, parent_id FROM folders WHERE id = ?", [currentId]);
    if (!folder) break;
    if (!(await getFolderAccess(userId, folder.id))) break;
    chain.unshift({ id: folder.id, name: folder.name });
    currentId = folder.parent_id;
  }
  return chain;
}

export async function collectDescendantFolderIds(rootFolderId: string): Promise<string[]> {
  const db = await getDb();
  const ids: string[] = [rootFolderId];
  const queue: string[] = [rootFolderId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const children = await db.queryAll<{ id: string }>("SELECT id FROM folders WHERE parent_id = ?", [curr]);
    for (const child of children) {
      ids.push(child.id);
      queue.push(child.id);
    }
  }
  return ids;
}

export async function permanentlyDeleteFolderTree(folderId: string): Promise<void> {
  const db = await getDb();
  const allFolderIds = await collectDescendantFolderIds(folderId);
  const placeholders = allFolderIds.map(() => "?").join(",");

  const files = await db.queryAll<{ id: string; storage_key: string }>(
    `SELECT id, storage_key FROM files WHERE folder_id IN (${placeholders})`,
    allFolderIds
  );

  for (const file of files) {
    await deleteBlob(file.storage_key);
    await db.execute("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?", [file.id]);
    await db.execute("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?", [file.id]);
  }

  for (const fid of allFolderIds) {
    await db.execute("DELETE FROM share_links WHERE resource_type = 'folder' AND resource_id = ?", [fid]);
    await db.execute("DELETE FROM item_shares WHERE resource_type = 'folder' AND resource_id = ?", [fid]);
  }

  await db.execute(`DELETE FROM files WHERE folder_id IN (${placeholders})`, allFolderIds);
  await db.execute("DELETE FROM folders WHERE id = ?", [folderId]);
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
