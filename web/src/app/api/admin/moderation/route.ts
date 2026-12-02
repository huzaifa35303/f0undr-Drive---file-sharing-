import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/drive";
import { deleteBlob } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const db = getDb();

  const files = db
    .prepare(
      `SELECT f.id, f.name, f.mime_type, f.size_bytes, f.sha256, f.trashed_at, f.created_at, f.updated_at,
              u.name as owner_name, u.email as owner_email
       FROM files f
       JOIN users u ON u.id = f.owner_id
       ORDER BY f.size_bytes DESC, f.updated_at DESC
       LIMIT 100`
    )
    .all();

  const shareLinks = db
    .prepare(
      `SELECT l.id, l.token, l.resource_type, l.resource_id, l.permission, l.expires_at, l.download_count, l.created_at,
              CASE WHEN l.password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
              u.name as owner_name, u.email as owner_email,
              COALESCE(f.name, d.name, 'Deleted item') as resource_name
       FROM share_links l
       JOIN users u ON u.id = l.owner_id
       LEFT JOIN files f ON l.resource_type = 'file' AND f.id = l.resource_id
       LEFT JOIN folders d ON l.resource_type = 'folder' AND d.id = l.resource_id
       ORDER BY l.created_at DESC`
    )
    .all();

  return NextResponse.json({ files, shareLinks });
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const fileId = req.nextUrl.searchParams.get("fileId");
  const linkId = req.nextUrl.searchParams.get("linkId");
  const db = getDb();

  if (fileId) {
    const file = db.prepare("SELECT id, name, storage_key FROM files WHERE id = ?").get(fileId) as
      | { id: string; name: string; storage_key: string }
      | undefined;
    if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

    deleteBlob(file.storage_key);
    db.prepare("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?").run(fileId);
    db.prepare("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?").run(fileId);
    db.prepare("DELETE FROM files WHERE id = ?").run(fileId);
    logActivity(admin.id, "admin_purge_file", "file", fileId, file.name);
    return NextResponse.json({ ok: true });
  }

  if (linkId) {
    db.prepare("DELETE FROM share_links WHERE id = ?").run(linkId);
    logActivity(admin.id, "admin_revoke_link", "file", linkId, linkId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "fileId or linkId is required." }, { status: 400 });
}
