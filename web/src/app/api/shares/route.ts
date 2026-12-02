import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser, hashPassword } from "@/lib/auth";
import { getFileAccess, getFolderAccess, logActivity, ResourceType, SharePermission } from "@/lib/drive";

function verifyCanManageShares(userId: string, resourceType: ResourceType, resourceId: string): boolean {
  const access =
    resourceType === "folder" ? getFolderAccess(userId, resourceId) : getFileAccess(userId, resourceId);
  return access === "owner" || access === "editor";
}

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const resourceType = req.nextUrl.searchParams.get("resourceType") as ResourceType | null;
  const resourceId = req.nextUrl.searchParams.get("resourceId");
  if ((resourceType !== "file" && resourceType !== "folder") || !resourceId) {
    return NextResponse.json({ error: "resourceType and resourceId are required." }, { status: 400 });
  }

  if (!verifyCanManageShares(user.id, resourceType, resourceId)) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const db = getDb();
  const links = db
    .prepare(
      `SELECT id, token, resource_type, resource_id, permission,
              CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
              expires_at, download_count, created_at
       FROM share_links
       WHERE resource_type = ? AND resource_id = ?
       ORDER BY created_at DESC`
    )
    .all(resourceType, resourceId);

  const userShares = db
    .prepare(
      `SELECT s.id, s.permission, s.created_at, u.id as user_id, u.email, u.name
       FROM item_shares s
       JOIN users u ON u.id = s.shared_with_user_id
       WHERE s.resource_type = ? AND s.resource_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(resourceType, resourceId);

  return NextResponse.json({ links, userShares });
}

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as {
    mode?: "link" | "user";
    resourceType?: ResourceType;
    resourceId?: string;
    permission?: SharePermission;
    password?: string;
    expiresInHours?: number | null;
    email?: string;
  };

  const resourceType = body.resourceType;
  const resourceId = body.resourceId;
  const permission: SharePermission = body.permission === "editor" ? "editor" : "viewer";

  if ((resourceType !== "file" && resourceType !== "folder") || !resourceId) {
    return NextResponse.json({ error: "Invalid resource." }, { status: 400 });
  }

  if (!verifyCanManageShares(user.id, resourceType, resourceId)) {
    return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  }

  const db = getDb();
  const table = resourceType === "folder" ? "folders" : "files";
  const target = db.prepare(`SELECT id, name, owner_id FROM ${table} WHERE id = ?`).get(resourceId) as
    | { id: string; name: string; owner_id: string }
    | undefined;
  if (!target) return NextResponse.json({ error: "Resource not found." }, { status: 404 });

  if (body.mode === "user") {
    const email = (body.email ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "Recipient email is required." }, { status: 400 });
    const recipient = db.prepare("SELECT id, email, name FROM users WHERE email = ?").get(email) as
      | { id: string; email: string; name: string }
      | undefined;
    if (!recipient) {
      return NextResponse.json(
        { error: "No user found with that email. Ask the user to register or create their account in Admin Panel." },
        { status: 404 }
      );
    }
    if (recipient.id === target.owner_id) {
      return NextResponse.json({ error: "Owner already has full access." }, { status: 400 });
    }

    const now = new Date().toISOString();
    const shareId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO item_shares (id, resource_type, resource_id, owner_id, shared_with_user_id, permission, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(resource_type, resource_id, shared_with_user_id)
       DO UPDATE SET permission = excluded.permission`
    ).run(shareId, resourceType, resourceId, target.owner_id, recipient.id, permission, now);

    logActivity(user.id, "share_user", resourceType, resourceId, target.name, `Shared with ${recipient.email} (${permission})`);
    return NextResponse.json({ ok: true, sharedWith: recipient, permission }, { status: 201 });
  }

  // Public link creation
  const token = crypto.randomBytes(12).toString("base64url");
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt =
    typeof body.expiresInHours === "number" && body.expiresInHours > 0
      ? new Date(now.getTime() + body.expiresInHours * 3600 * 1000).toISOString()
      : null;
  const passwordHash = body.password?.trim() ? hashPassword(body.password.trim()) : null;

  db.prepare(
    `INSERT INTO share_links (id, token, resource_type, resource_id, owner_id, permission, password_hash, expires_at, download_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, token, resourceType, resourceId, target.owner_id, permission, passwordHash, expiresAt, now.toISOString());

  logActivity(user.id, "share_link", resourceType, resourceId, target.name, `Created public ${permission} link`);
  return NextResponse.json(
    {
      link: {
        id,
        token,
        resource_type: resourceType,
        resource_id: resourceId,
        permission,
        has_password: passwordHash ? 1 : 0,
        expires_at: expiresAt,
        download_count: 0,
        created_at: now.toISOString(),
      },
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const linkId = req.nextUrl.searchParams.get("linkId");
  const itemShareId = req.nextUrl.searchParams.get("itemShareId");
  const db = getDb();

  if (linkId) {
    const row = db.prepare("SELECT resource_type, resource_id FROM share_links WHERE id = ?").get(linkId) as
      | { resource_type: ResourceType; resource_id: string }
      | undefined;
    if (!row) return NextResponse.json({ error: "Link not found." }, { status: 404 });
    if (!verifyCanManageShares(user.id, row.resource_type, row.resource_id)) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }
    db.prepare("DELETE FROM share_links WHERE id = ?").run(linkId);
    return NextResponse.json({ ok: true });
  }

  if (itemShareId) {
    const row = db.prepare("SELECT resource_type, resource_id FROM item_shares WHERE id = ?").get(itemShareId) as
      | { resource_type: ResourceType; resource_id: string }
      | undefined;
    if (!row) return NextResponse.json({ error: "Share not found." }, { status: 404 });
    if (!verifyCanManageShares(user.id, row.resource_type, row.resource_id)) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }
    db.prepare("DELETE FROM item_shares WHERE id = ?").run(itemShareId);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "linkId or itemShareId is required." }, { status: 400 });
}
