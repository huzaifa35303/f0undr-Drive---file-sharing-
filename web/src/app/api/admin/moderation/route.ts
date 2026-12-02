import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/drive";
import { deleteBlob } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const db = await getDb();

  const files = await db.queryAll(
    `SELECT f.id, f.name, f.mime_type, f.size_bytes, f.sha256, f.trashed_at, f.created_at, f.updated_at,
            u.name as owner_name, u.email as owner_email
     FROM files f
     JOIN users u ON u.id = f.owner_id
     ORDER BY f.size_bytes DESC, f.updated_at DESC
     LIMIT 100`
  );

  const shareLinks = await db.queryAll(
    `SELECT l.id, l.token, l.resource_type, l.resource_id, l.permission, l.expires_at, l.download_count, l.created_at,
            CASE WHEN l.password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
            u.name as owner_name, u.email as owner_email,
            COALESCE(f.name, d.name, 'Deleted item') as resource_name
     FROM share_links l
     JOIN users u ON u.id = l.owner_id
     LEFT JOIN files f ON l.resource_type = 'file' AND f.id = l.resource_id
     LEFT JOIN folders d ON l.resource_type = 'folder' AND d.id = l.resource_id
     ORDER BY l.created_at DESC`
  );

  return NextResponse.json({ files, shareLinks });
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const fileId = req.nextUrl.searchParams.get("fileId");
  const linkId = req.nextUrl.searchParams.get("linkId");
  const db = await getDb();

  if (fileId) {
    const file = await db.queryOne<{ id: string; name: string; storage_key: string }>(
      "SELECT id, name, storage_key FROM files WHERE id = ?",
      [fileId]
    );
    if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

    await deleteBlob(file.storage_key);
    await db.execute("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?", [fileId]);
    await db.execute("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?", [fileId]);
    await db.execute("DELETE FROM files WHERE id = ?", [fileId]);
    await logActivity(admin.id, "admin_purge_file", "file", fileId, file.name);
    return NextResponse.json({ ok: true });
  }

  if (linkId) {
    await db.execute("DELETE FROM share_links WHERE id = ?", [linkId]);
    await logActivity(admin.id, "admin_revoke_link", "file", linkId, linkId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "fileId or linkId is required." }, { status: 400 });
}
