import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/drive";
import { deleteBlob } from "@/lib/storage";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const { id } = await context.params;
  const db = await getDb();

  const user = await db.queryOne(
    `SELECT id, email, name, role, storage_quota_bytes, age_confirmed, accepted_terms_at, marketing_opt_in, created_at
     FROM users WHERE id = ?`,
    [id]
  );
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const folders = await db.queryAll(
    `SELECT id, name, parent_id, is_starred, trashed_at, created_at, updated_at
     FROM folders WHERE owner_id = ? ORDER BY updated_at DESC`,
    [id]
  );

  const files = await db.queryAll(
    `SELECT id, name, mime_type, size_bytes, folder_id, sha256, is_starred, trashed_at, created_at, updated_at
     FROM files WHERE owner_id = ? ORDER BY updated_at DESC`,
    [id]
  );

  const shareLinks = await db.queryAll(
    `SELECT l.id, l.token, l.resource_type, l.resource_id, l.permission, l.expires_at, l.download_count, l.created_at,
            CASE WHEN l.password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
            COALESCE(f.name, d.name, 'Deleted item') as resource_name
     FROM share_links l
     LEFT JOIN files f ON l.resource_type = 'file' AND f.id = l.resource_id
     LEFT JOIN folders d ON l.resource_type = 'folder' AND d.id = l.resource_id
     WHERE l.owner_id = ?
     ORDER BY l.created_at DESC`,
    [id]
  );

  const activities = await db.queryAll(
    `SELECT id, action, resource_type, resource_id, resource_name, details, created_at
     FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
    [id]
  );

  const logs = await db.queryAll(
    `SELECT id, level, event, message, created_at
     FROM system_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
    [id]
  );

  return NextResponse.json({ user, folders, files, shareLinks, activities, logs });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const { id } = await context.params;
  const body = (await req.json()) as {
    role?: "admin" | "user";
    quotaGb?: number;
    password?: string;
    name?: string;
  };

  const db = await getDb();
  const target = await db.queryOne<{ id: string; email: string; role: string }>(
    "SELECT id, email, role FROM users WHERE id = ?",
    [id]
  );
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  if (body.role !== undefined) {
    if (id === admin.id && body.role !== "admin") {
      return NextResponse.json({ error: "You cannot demote your own admin account." }, { status: 400 });
    }
    const nextRole = body.role === "admin" ? "admin" : "user";
    await db.execute("UPDATE users SET role = ? WHERE id = ?", [nextRole, id]);
  }

  if (typeof body.quotaGb === "number" && body.quotaGb > 0) {
    const quotaBytes = Math.round(body.quotaGb * 1024 * 1024 * 1024);
    await db.execute("UPDATE users SET storage_quota_bytes = ? WHERE id = ?", [quotaBytes, id]);
  }

  if (typeof body.name === "string" && body.name.trim()) {
    await db.execute("UPDATE users SET name = ? WHERE id = ?", [body.name.trim(), id]);
  }

  if (typeof body.password === "string" && body.password.length >= 8) {
    await db.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
      hashPassword(body.password),
      id,
    ]);
  }

  await logActivity(admin.id, "admin_update_user", "file", id, target.email);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin(req);
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const { id } = await context.params;
  if (id === admin.id) {
    return NextResponse.json({ error: "You cannot delete your own active admin account." }, { status: 400 });
  }

  const db = await getDb();
  const target = await db.queryOne<{ id: string; email: string }>(
    "SELECT id, email FROM users WHERE id = ?",
    [id]
  );
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const files = await db.queryAll<{ storage_key: string }>(
    "SELECT storage_key FROM files WHERE owner_id = ?",
    [id]
  );
  for (const file of files) {
    await deleteBlob(file.storage_key);
  }

  await db.execute("DELETE FROM users WHERE id = ?", [id]);
  await logActivity(admin.id, "admin_delete_user", "file", id, target.email);
  return NextResponse.json({ ok: true });
}
