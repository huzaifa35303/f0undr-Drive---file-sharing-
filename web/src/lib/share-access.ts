import { getDb } from "./db";
import { verifyPassword } from "./auth";

export interface ShareLinkRow {
  id: string;
  token: string;
  resource_type: "file" | "folder";
  resource_id: string;
  owner_id: string;
  permission: "viewer" | "editor";
  password_hash: string | null;
  expires_at: string | null;
  download_count: number;
  created_at: string;
}

export function getValidShareLink(token: string): { link: ShareLinkRow } | { error: string; status: number } {
  const db = getDb();
  const link = db.prepare("SELECT * FROM share_links WHERE token = ?").get(token) as ShareLinkRow | undefined;
  if (!link) return { error: "Share link not found.", status: 404 };
  if (link.expires_at && new Date(link.expires_at).getTime() <= Date.now()) {
    return { error: "This share link has expired.", status: 410 };
  }
  return { link };
}

export function isSharePasswordValid(link: ShareLinkRow, suppliedPassword: string | null | undefined): boolean {
  if (!link.password_hash) return true;
  if (!suppliedPassword) return false;
  return verifyPassword(suppliedPassword, link.password_hash);
}

export function isFileWithinFolder(fileFolderId: string | null, ancestorFolderId: string): boolean {
  if (!fileFolderId) return false;
  if (fileFolderId === ancestorFolderId) return true;
  const db = getDb();
  let curr: string | null = fileFolderId;
  const visited = new Set<string>();
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    if (curr === ancestorFolderId) return true;
    const row = db.prepare("SELECT parent_id FROM folders WHERE id = ?").get(curr) as
      | { parent_id: string | null }
      | undefined;
    if (!row) break;
    curr = row.parent_id;
  }
  return false;
}
