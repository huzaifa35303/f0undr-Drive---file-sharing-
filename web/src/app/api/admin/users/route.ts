import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/drive";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const db = getDb();
  const users = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.storage_quota_bytes, u.created_at,
              COALESCE(f.used_bytes, 0) as used_bytes,
              COALESCE(f.file_count, 0) as file_count,
              COALESCE(d.folder_count, 0) as folder_count
       FROM users u
       LEFT JOIN (
         SELECT owner_id, SUM(size_bytes) as used_bytes, COUNT(*) as file_count
         FROM files GROUP BY owner_id
       ) f ON f.owner_id = u.id
       LEFT JOIN (
         SELECT owner_id, COUNT(*) as folder_count
         FROM folders WHERE trashed_at IS NULL GROUP BY owner_id
       ) d ON d.owner_id = u.id
       ORDER BY u.created_at ASC`
    )
    .all();

  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = (await req.json()) as {
    name?: string;
    email?: string;
    password?: string;
    role?: "admin" | "user";
    quotaGb?: number;
  };

  const email = (body.email ?? "").trim().toLowerCase();
  const name = (body.name ?? "").trim() || email.split("@")[0];
  const password = body.password ?? "";
  const role = body.role === "admin" ? "admin" : "user";
  const quotaGb = typeof body.quotaGb === "number" && body.quotaGb > 0 ? body.quotaGb : 5;

  if (!email || password.length < 6) {
    return NextResponse.json({ error: "Valid email and password (6+ chars) are required." }, { status: 400 });
  }

  const db = getDb();
  if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
    return NextResponse.json({ error: "Email already exists." }, { status: 409 });
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const quotaBytes = Math.round(quotaGb * 1024 * 1024 * 1024);

  db.prepare(
    "INSERT INTO users (id, email, name, password_hash, role, storage_quota_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, email, name, hashPassword(password), role, quotaBytes, now);

  logActivity(admin.id, "admin_create_user", "file", id, email, `Role: ${role}, Quota: ${quotaGb} GB`);
  return NextResponse.json({ ok: true, id }, { status: 201 });
}
