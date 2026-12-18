import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser, hashPassword } from "@/lib/auth";
import { getFileAccess, getFolderAccess, logActivity, ResourceType, SharePermission } from "@/lib/drive";

async function verifyCanManageShares(
  userId: string,
  resourceType: ResourceType,
  resourceId: string
): Promise<boolean> {
  const access =
    resourceType === "folder"
      ? await getFolderAccess(userId, resourceId)
      : await getFileAccess(userId, resourceId);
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

  if (!(await verifyCanManageShares(user.id, resourceType, resourceId))) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const db = await getDb();
  const links = await db.queryAll(
    `SELECT id, token, resource_type, resource_id, permission,
            CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
            expires_at, download_count, created_at, max_downloads, views, last_access, notify
     FROM share_links
     WHERE resource_type = ? AND resource_id = ?
     ORDER BY created_at DESC`,
    [resourceType, resourceId]
  );

  const userShares = await db.queryAll(
    `SELECT s.id, s.permission, s.created_at, u.id as user_id, u.email, u.name
     FROM item_shares s
     JOIN users u ON u.id = s.shared_with_user_id
     WHERE s.resource_type = ? AND s.resource_id = ?
     ORDER BY s.created_at DESC`,
    [resourceType, resourceId]
  );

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
    maxDownloads?: number | null;
    notify?: boolean;
    expiresInHours?: number | null;
    email?: string;
  };

  const resourceType = body.resourceType;
  const resourceId = body.resourceId;
  const permission: SharePermission = body.permission === "editor" ? "editor" : "viewer";

  if ((resourceType !== "file" && resourceType !== "folder") || !resourceId) {
    return NextResponse.json({ error: "Invalid resource." }, { status: 400 });
  }

  if (!(await verifyCanManageShares(user.id, resourceType, resourceId))) {
    return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  }

  const db = await getDb();
  const table = resourceType === "folder" ? "folders" : "files";
  const target = await db.queryOne<{ id: string; name: string; owner_id: string }>(
    `SELECT id, name, owner_id FROM ${table} WHERE id = ?`,
    [resourceId]
  );
  if (!target) return NextResponse.json({ error: "Resource not found." }, { status: 404 });

  if (body.mode === "user") {
    const email = (body.email ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "Recipient email is required." }, { status: 400 });
    const recipient = await db.queryOne<{ id: string; email: string; name: string }>(
      "SELECT id, email, name FROM users WHERE email = ?",
      [email]
    );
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
    await db.execute(
      `INSERT INTO item_shares (id, resource_type, resource_id, owner_id, shared_with_user_id, permission, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(resource_type, resource_id, shared_with_user_id)
       DO UPDATE SET permission = excluded.permission`,
      [shareId, resourceType, resourceId, target.owner_id, recipient.id, permission, now]
    );

    await logActivity(
      user.id,
      "share_user",
      resourceType,
      resourceId,
      target.name,
      `Shared with ${recipient.email} (${permission})`
    );
    return NextResponse.json({ ok: true, sharedWith: recipient, permission }, { status: 201 });
  }

  const token = crypto.randomBytes(12).toString("base64url");
  const id = crypto.randomUUID();
  const now = new Date();
  const limit = body.maxDownloads ?? null;
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 1000000)) {
    return NextResponse.json({error:"Enter a limit between 1 and 1,000,000."}, {status:400});
  }
  const expiresAt =
    typeof body.expiresInHours === "number" && body.expiresInHours > 0
      ? new Date(now.getTime() + body.expiresInHours * 3600 * 1000).toISOString()
      : null;
  const passwordHash = body.password?.trim() ? hashPassword(body.password.trim()) : null;

  await db.execute(
    `INSERT INTO share_links (id, token, resource_type, resource_id, owner_id, permission, password_hash, expires_at, download_count, created_at, max_downloads, notify)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [id, token, resourceType, resourceId, target.owner_id, permission, passwordHash, expiresAt, now.toISOString(), limit, body.notify ? 1 : 0]
  );

  await logActivity(
    user.id,
    "share_link",
    resourceType,
    resourceId,
    target.name,
    `Created public ${permission} link`
  );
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
  const db = await getDb();

  if (linkId) {
    const row = await db.queryOne<{ resource_type: ResourceType; resource_id: string }>(
      "SELECT resource_type, resource_id FROM share_links WHERE id = ?",
      [linkId]
    );
    if (!row) return NextResponse.json({ error: "Link not found." }, { status: 404 });
    if (!(await verifyCanManageShares(user.id, row.resource_type, row.resource_id))) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }
    await db.execute("DELETE FROM share_links WHERE id = ?", [linkId]);
    return NextResponse.json({ ok: true });
  }

  if (itemShareId) {
    const row = await db.queryOne<{ resource_type: ResourceType; resource_id: string }>(
      "SELECT resource_type, resource_id FROM item_shares WHERE id = ?",
      [itemShareId]
    );
    if (!row) return NextResponse.json({ error: "Share not found." }, { status: 404 });
    if (!(await verifyCanManageShares(user.id, row.resource_type, row.resource_id))) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }
    await db.execute("DELETE FROM item_shares WHERE id = ?", [itemShareId]);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "linkId or itemShareId is required." }, { status: 400 });
}
