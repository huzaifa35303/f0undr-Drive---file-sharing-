import crypto from "node:crypto";
import { getDb } from "./db";
import { deleteBlob } from "./storage";

export type ResourceType = "file" | "folder";
export type SharePermission = "viewer" | "editor";

export interface FolderRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  is_starred: number;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FileRow {
  id: string;
  owner_id: string;
  folder_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  sha256: string;
  is_starred: number;
  trashed_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export function logActivity(
  userId: string,
  action: string,
  resourceType: ResourceType,
  resourceId: string,
  resourceName: string,
  details?: string
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO activity_logs (id, user_id, action, resource_type, resource_id, resource_name, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, action, resourceType, resourceId, resourceName, details ?? null, new Date().toISOString());
}

export function logSystemEvent(
  userId: string,
  event: string,
  message: string,
  level: "info" | "warn" | "error" = "info"
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO system_logs (id, user_id, level, event, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, level, event, message, new Date().toISOString());
}

export function getUserStorageUsage(userId: string): { usedBytes: number; quotaBytes: number; fileCount: number } {
  const db = getDb();
  const usage = db
    .prepare("SELECT COALESCE(SUM(size_bytes), 0) as usedBytes, COUNT(*) as fileCount FROM files WHERE owner_id = ?")
    .get(userId) as { usedBytes: number; fileCount: number };
  const user = db.prepare("SELECT storage_quota_bytes FROM users WHERE id = ?").get(userId) as
    | { storage_quota_bytes: number }
    | undefined;
  return {
    usedBytes: usage?.usedBytes ?? 0,
    quotaBytes: user?.storage_quota_bytes ?? 5 * 1024 * 1024 * 1024,
    fileCount: usage?.fileCount ?? 0,
  };
}

/**
 * Checks if a user has access to a folder directly or via ancestor folder share.
 */
export function getFolderAccess(userId: string, folderId: string): "owner" | SharePermission | null {
  const db = getDb();
  let currentId: string | null = folderId;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder = db.prepare("SELECT id, owner_id, parent_id, trashed_at FROM folders WHERE id = ?").get(currentId) as
      | { id: string; owner_id: string; parent_id: string | null; trashed_at: string | null }
      | undefined;

    if (!folder) return null;
    if (folder.owner_id === userId) return "owner";

    if (!folder.trashed_at) {
      const directShare = db
        .prepare(
          `SELECT permission FROM item_shares
           WHERE resource_type = 'folder' AND resource_id = ? AND shared_with_user_id = ?`
        )
        .get(folder.id, userId) as { permission: SharePermission } | undefined;
      if (directShare) return directShare.permission;
    }

    currentId = folder.parent_id;
  }

  return null;
}

export function getFileAccess(userId: string, fileId: string): "owner" | SharePermission | null {
  const db = getDb();
  const file = db.prepare("SELECT id, owner_id, folder_id, trashed_at FROM files WHERE id = ?").get(fileId) as
    | { id: string; owner_id: string; folder_id: string | null; trashed_at: string | null }
    | undefined;
  if (!file) return null;
  if (file.owner_id === userId) return "owner";
  if (file.trashed_at) return null;

  const directShare = db
    .prepare(
      `SELECT permission FROM item_shares
       WHERE resource_type = 'file' AND resource_id = ? AND shared_with_user_id = ?`
    )
    .get(file.id, userId) as { permission: SharePermission } | undefined;
  if (directShare) return directShare.permission;

  if (file.folder_id) {
    return getFolderAccess(userId, file.folder_id);
  }
  return null;
}

export function getBreadcrumbs(userId: string, folderId: string | null): Array<{ id: string; name: string }> {
  if (!folderId) return [];
  const db = getDb();
  const chain: Array<{ id: string; name: string }> = [];
  let currentId: string | null = folderId;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder = db
      .prepare("SELECT id, name, parent_id, owner_id FROM folders WHERE id = ?")
      .get(currentId) as { id: string; name: string; parent_id: string | null; owner_id: string } | undefined;
    if (!folder) break;
    if (!getFolderAccess(userId, folder.id)) break;
    chain.unshift({ id: folder.id, name: folder.name });
    currentId = folder.parent_id;
  }
  return chain;
}

export function collectDescendantFolderIds(rootFolderId: string): string[] {
  const db = getDb();
  const ids: string[] = [rootFolderId];
  const queue: string[] = [rootFolderId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const children = db.prepare("SELECT id FROM folders WHERE parent_id = ?").all(curr) as Array<{ id: string }>;
    for (const child of children) {
      ids.push(child.id);
      queue.push(child.id);
    }
  }
  return ids;
}

export function permanentlyDeleteFolderTree(folderId: string): void {
  const db = getDb();
  const allFolderIds = collectDescendantFolderIds(folderId);
  const placeholders = allFolderIds.map(() => "?").join(",");

  const files = db
    .prepare(`SELECT id, storage_key FROM files WHERE folder_id IN (${placeholders})`)
    .all(...allFolderIds) as Array<{ id: string; storage_key: string }>;

  for (const file of files) {
    deleteBlob(file.storage_key);
    db.prepare("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?").run(file.id);
    db.prepare("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?").run(file.id);
  }

  for (const fid of allFolderIds) {
    db.prepare("DELETE FROM share_links WHERE resource_type = 'folder' AND resource_id = ?").run(fid);
    db.prepare("DELETE FROM item_shares WHERE resource_type = 'folder' AND resource_id = ?").run(fid);
  }

  db.prepare(`DELETE FROM files WHERE folder_id IN (${placeholders})`).run(...allFolderIds);
  db.prepare("DELETE FROM folders WHERE id = ?").run(folderId);
}
