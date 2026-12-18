import { getDb } from "./db";
import { verifyPassword } from "./auth";

export interface ShareLinkRow {
  max_downloads: number | null; notify: number;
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

export async function getValidShareLink(
  token: string
): Promise<{ link: ShareLinkRow } | { error: string; status: number }> {
  const db = await getDb();
  const link = await db.queryOne<ShareLinkRow>("SELECT * FROM share_links WHERE token = ?", [token]);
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

export async function isFileWithinFolder(
  fileFolderId: string | null,
  ancestorFolderId: string
): Promise<boolean> {
  if (!fileFolderId) return false;
  if (fileFolderId === ancestorFolderId) return true;
  const db = await getDb();
  let curr: string | null = fileFolderId;
  const visited = new Set<string>();
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    if (curr === ancestorFolderId) return true;
    const row: { parent_id: string | null } | undefined = await db.queryOne(
      "SELECT parent_id FROM folders WHERE id = ?",
      [curr]
    );
    if (!row) break;
    curr = row.parent_id;
  }
  return false;
}
