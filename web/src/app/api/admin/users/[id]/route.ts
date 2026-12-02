import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/drive";
import { deleteBlob } from "@/lib/storage";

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

  if (typeof body.password === "string" && body.password.length >= 6) {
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
