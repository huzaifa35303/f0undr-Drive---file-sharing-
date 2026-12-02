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
  const db = getDb();

  const user = db
    .prepare(
      `SELECT id, email, name, role, storage_quota_bytes, age_confirmed, accepted_terms_at, marketing_opt_in, created_at
       FROM users WHERE id = ?`
    )
    .get(id);
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const folders = db
    .prepare(
      `SELECT id, name, parent_id, is_starred, trashed_at, created_at, updated_at
       FROM folders WHERE owner_id = ? ORDER BY updated_at DESC`
    )
    .all(id);

  const files = db
    .prepare(
      `SELECT id, name, mime_type, size_bytes, folder_id, sha256, is_starred, trashed_at, created_at, updated_at
       FROM files WHERE owner_id = ? ORDER BY updated_at DESC`
    )
    .all(id);

  const shareLinks = db
    .prepare(
      `SELECT l.id, l.token, l.resource_type, l.resource_id, l.permission, l.expires_at, l.download_count, l.created_at,
              CASE WHEN l.password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
              COALESCE(f.name, d.name, 'Deleted item') as resource_name
       FROM share_links l
       LEFT JOIN files f ON l.resource_type = 'file' AND f.id = l.resource_id
       LEFT JOIN folders d ON l.resource_type = 'folder' AND d.id = l.resource_id
       WHERE l.owner_id = ?
       ORDER BY l.created_at DESC`
    )
    .all(id);

  const activities = db
    .prepare(
      `SELECT id, action, resource_type, resource_id, resource_name, details, created_at
       FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .all(id);

  const logs = db
    .prepare(
      `SELECT id, level, event, message, created_at
       FROM system_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`
    )
    .all(id);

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

  const db = getDb();
  const target = db.prepare("SELECT id, email, role FROM users WHERE id = ?").get(id) as
    | { id: string; email: string; role: string }
    | undefined;
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  if (body.role !== undefined) {
    if (id === admin.id && body.role !== "admin") {
      return NextResponse.json({ error: "You cannot demote your own admin account." }, { status: 400 });
    }
    const nextRole = body.role === "admin" ? "admin" : "user";
    db.prepare("UPDATE users SET role = ? WHERE id = ?").run(nextRole, id);
  }

  if (typeof body.quotaGb === "number" && body.quotaGb > 0) {
    const quotaBytes = Math.round(body.quotaGb * 1024 * 1024 * 1024);
    db.prepare("UPDATE users SET storage_quota_bytes = ? WHERE id = ?").run(quotaBytes, id);
  }

  if (typeof body.name === "string" && body.name.trim()) {
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(body.name.trim(), id);
  }

  if (typeof body.password === "string" && body.password.length >= 8) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(body.password), id);
  }

  logActivity(admin.id, "admin_update_user", "file", id, target.email);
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

  const db = getDb();
  const target = db.prepare("SELECT id, email FROM users WHERE id = ?").get(id) as
    | { id: string; email: string }
    | undefined;
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const files = db.prepare("SELECT storage_key FROM files WHERE owner_id = ?").all(id) as Array<{
    storage_key: string;
  }>;
  for (const file of files) {
    deleteBlob(file.storage_key);
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(id);
  logActivity(admin.id, "admin_delete_user", "file", id, target.email);
  return NextResponse.json({ ok: true });
}
