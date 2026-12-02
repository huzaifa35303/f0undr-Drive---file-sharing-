import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import {
  getFileAccess,
  getFolderAccess,
  logActivity,
  permanentlyDeleteFolderTree,
  ResourceType,
} from "@/lib/drive";
import { deleteBlob } from "@/lib/storage";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ type: string; id: string }> }
) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { type, id } = await context.params;
  if (type !== "file" && type !== "folder") {
    return NextResponse.json({ error: "Invalid resource type." }, { status: 400 });
  }

  const resourceType = type as ResourceType;
  const access = resourceType === "folder" ? getFolderAccess(user.id, id) : getFileAccess(user.id, id);
  if (access !== "owner" && access !== "editor") {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const body = (await req.json()) as {
    name?: string;
    isStarred?: boolean;
    trashed?: boolean;
    targetFolderId?: string | null;
  };

  const db = getDb();
  const now = new Date().toISOString();

  if (resourceType === "folder") {
    const existing = db.prepare("SELECT * FROM folders WHERE id = ?").get(id) as
      | { id: string; name: string; owner_id: string }
      | undefined;
    if (!existing) return NextResponse.json({ error: "Folder not found." }, { status: 404 });

    if (typeof body.name === "string" && body.name.trim()) {
      db.prepare("UPDATE folders SET name = ?, updated_at = ? WHERE id = ?").run(body.name.trim(), now, id);
      logActivity(user.id, "rename", "folder", id, body.name.trim());
    }
    if (typeof body.isStarred === "boolean") {
      db.prepare("UPDATE folders SET is_starred = ?, updated_at = ? WHERE id = ?").run(
        body.isStarred ? 1 : 0,
        now,
        id
      );
    }
    if (typeof body.trashed === "boolean") {
      if (access !== "owner") {
        return NextResponse.json({ error: "Only owners can trash or restore folders." }, { status: 403 });
      }
      db.prepare("UPDATE folders SET trashed_at = ?, updated_at = ? WHERE id = ?").run(
        body.trashed ? now : null,
        now,
        id
      );
      logActivity(user.id, body.trashed ? "trash" : "restore", "folder", id, existing.name);
    }
    if (body.targetFolderId !== undefined) {
      if (body.targetFolderId === id) {
        return NextResponse.json({ error: "Cannot move a folder into itself." }, { status: 400 });
      }
      if (body.targetFolderId) {
        const targetAccess = getFolderAccess(user.id, body.targetFolderId);
        if (targetAccess !== "owner" && targetAccess !== "editor") {
          return NextResponse.json({ error: "Cannot move to destination folder." }, { status: 403 });
        }
      }
      db.prepare("UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?").run(
        body.targetFolderId,
        now,
        id
      );
      logActivity(user.id, "move", "folder", id, existing.name);
    }

    const updated = db.prepare("SELECT * FROM folders WHERE id = ?").get(id);
    return NextResponse.json({ folder: updated });
  } else {
    const existing = db.prepare("SELECT * FROM files WHERE id = ?").get(id) as
      | { id: string; name: string; owner_id: string }
      | undefined;
    if (!existing) return NextResponse.json({ error: "File not found." }, { status: 404 });

    if (typeof body.name === "string" && body.name.trim()) {
      db.prepare("UPDATE files SET name = ?, updated_at = ? WHERE id = ?").run(body.name.trim(), now, id);
      logActivity(user.id, "rename", "file", id, body.name.trim());
    }
    if (typeof body.isStarred === "boolean") {
      db.prepare("UPDATE files SET is_starred = ?, updated_at = ? WHERE id = ?").run(
        body.isStarred ? 1 : 0,
        now,
        id
      );
    }
    if (typeof body.trashed === "boolean") {
      if (access !== "owner") {
        return NextResponse.json({ error: "Only owners can trash or restore files." }, { status: 403 });
      }
      db.prepare("UPDATE files SET trashed_at = ?, updated_at = ? WHERE id = ?").run(
        body.trashed ? now : null,
        now,
        id
      );
      logActivity(user.id, body.trashed ? "trash" : "restore", "file", id, existing.name);
    }
    if (body.targetFolderId !== undefined) {
      if (body.targetFolderId) {
        const targetAccess = getFolderAccess(user.id, body.targetFolderId);
        if (targetAccess !== "owner" && targetAccess !== "editor") {
          return NextResponse.json({ error: "Cannot move to destination folder." }, { status: 403 });
        }
      }
      db.prepare("UPDATE files SET folder_id = ?, updated_at = ? WHERE id = ?").run(
        body.targetFolderId,
        now,
        id
      );
      logActivity(user.id, "move", "file", id, existing.name);
    }

    const updated = db.prepare("SELECT * FROM files WHERE id = ?").get(id);
    return NextResponse.json({ file: updated });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ type: string; id: string }> }
) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { type, id } = await context.params;
  if (type !== "file" && type !== "folder") {
    return NextResponse.json({ error: "Invalid resource type." }, { status: 400 });
  }

  const db = getDb();
  if (type === "folder") {
    const folder = db.prepare("SELECT id, name, owner_id FROM folders WHERE id = ?").get(id) as
      | { id: string; name: string; owner_id: string }
      | undefined;
    if (!folder) return NextResponse.json({ error: "Folder not found." }, { status: 404 });
    if (folder.owner_id !== user.id) {
      return NextResponse.json({ error: "Only the owner can permanently delete this folder." }, { status: 403 });
    }
    permanentlyDeleteFolderTree(id);
    logActivity(user.id, "delete_permanent", "folder", id, folder.name);
    return NextResponse.json({ ok: true });
  } else {
    const file = db.prepare("SELECT id, name, owner_id, storage_key FROM files WHERE id = ?").get(id) as
      | { id: string; name: string; owner_id: string; storage_key: string }
      | undefined;
    if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });
    if (file.owner_id !== user.id) {
      return NextResponse.json({ error: "Only the owner can permanently delete this file." }, { status: 403 });
    }
    deleteBlob(file.storage_key);
    db.prepare("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?").run(id);
    db.prepare("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?").run(id);
    db.prepare("DELETE FROM files WHERE id = ?").run(id);
    logActivity(user.id, "delete_permanent", "file", id, file.name);
    return NextResponse.json({ ok: true });
  }
}
