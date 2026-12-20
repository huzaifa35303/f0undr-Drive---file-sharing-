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
  const access =
    resourceType === "folder" ? await getFolderAccess(user.id, id) : await getFileAccess(user.id, id);
  if (access !== "owner" && access !== "editor") {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const body = (await req.json()) as {
    name?: string;
    isStarred?: boolean;
    trashed?: boolean;
    targetFolderId?: string | null;
  };

  const db = await getDb();
  if(resourceType==="folder"&&body.targetFolderId){
    const cycle=await db.queryOne("WITH RECURSIVE chain(id,parent_id) AS (SELECT id,parent_id FROM folders WHERE id=? UNION SELECT f.id,f.parent_id FROM folders f JOIN chain c ON f.id=c.parent_id) SELECT id FROM chain WHERE id=?",[body.targetFolderId,id]);
    if(cycle)return NextResponse.json({error:"Cannot move into a descendant."},{status:400});
  }
  const now = new Date().toISOString();

  if (resourceType === "folder") {
    const existing = await db.queryOne<{ id: string; name: string; owner_id: string }>(
      "SELECT id, name, owner_id FROM folders WHERE id = ?",
      [id]
    );
    if (!existing) return NextResponse.json({ error: "Folder not found." }, { status: 404 });

    if (typeof body.name === "string" && body.name.trim()) {
      await db.execute("UPDATE folders SET name = ?, updated_at = ? WHERE id = ?", [
        body.name.trim(),
        now,
        id,
      ]);
      await logActivity(user.id, "rename", "folder", id, body.name.trim());
    }
    if (typeof body.isStarred === "boolean") {
      await db.execute("UPDATE folders SET is_starred = ?, updated_at = ? WHERE id = ?", [
        body.isStarred ? 1 : 0,
        now,
        id,
      ]);
    }
    if (typeof body.trashed === "boolean") {
      if (access !== "owner") {
        return NextResponse.json({ error: "Only owners can trash or restore folders." }, { status: 403 });
      }
      await db.execute("UPDATE folders SET trashed_at = ?, updated_at = ? WHERE id = ?", [
        body.trashed ? now : null,
        now,
        id,
      ]);
      await logActivity(user.id, body.trashed ? "trash" : "restore", "folder", id, existing.name);
    }
    if (body.targetFolderId !== undefined) {
      if (body.targetFolderId === id) {
        return NextResponse.json({ error: "Cannot move a folder into itself." }, { status: 400 });
      }
      if (body.targetFolderId) {
        const targetAccess = await getFolderAccess(user.id, body.targetFolderId);
        if (targetAccess !== "owner" && targetAccess !== "editor") {
          return NextResponse.json({ error: "Cannot move to destination folder." }, { status: 403 });
        }
      }
      await db.execute("UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?", [
        body.targetFolderId,
        now,
        id,
      ]);
      await logActivity(user.id, "move", "folder", id, existing.name);
    }

    const updated = await db.queryOne("SELECT * FROM folders WHERE id = ?", [id]);
    return NextResponse.json({ folder: updated });
  } else {
    const existing = await db.queryOne<{ id: string; name: string; owner_id: string }>(
      "SELECT id, name, owner_id FROM files WHERE id = ?",
      [id]
    );
    if (!existing) return NextResponse.json({ error: "File not found." }, { status: 404 });

    if (typeof body.name === "string" && body.name.trim()) {
      await db.execute("UPDATE files SET name = ?, updated_at = ? WHERE id = ?", [
        body.name.trim(),
        now,
        id,
      ]);
      await logActivity(user.id, "rename", "file", id, body.name.trim());
    }
    if (typeof body.isStarred === "boolean") {
      await db.execute("UPDATE files SET is_starred = ?, updated_at = ? WHERE id = ?", [
        body.isStarred ? 1 : 0,
        now,
        id,
      ]);
    }
    if (typeof body.trashed === "boolean") {
      if (access !== "owner") {
        return NextResponse.json({ error: "Only owners can trash or restore files." }, { status: 403 });
      }
      await db.execute("UPDATE files SET trashed_at = ?, updated_at = ? WHERE id = ?", [
        body.trashed ? now : null,
        now,
        id,
      ]);
      await logActivity(user.id, body.trashed ? "trash" : "restore", "file", id, existing.name);
    }
    if (body.targetFolderId !== undefined) {
      if (body.targetFolderId) {
        const targetAccess = await getFolderAccess(user.id, body.targetFolderId);
        if (targetAccess !== "owner" && targetAccess !== "editor") {
          return NextResponse.json({ error: "Cannot move to destination folder." }, { status: 403 });
        }
      }
      await db.execute("UPDATE files SET folder_id = ?, updated_at = ? WHERE id = ?", [
        body.targetFolderId,
        now,
        id,
      ]);
      await logActivity(user.id, "move", "file", id, existing.name);
    }

    const updated = await db.queryOne("SELECT * FROM files WHERE id = ?", [id]);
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

  const db = await getDb();
  if (type === "folder") {
    const folder = await db.queryOne<{ id: string; name: string; owner_id: string }>(
      "SELECT id, name, owner_id FROM folders WHERE id = ?",
      [id]
    );
    if (!folder) return NextResponse.json({ error: "Folder not found." }, { status: 404 });
    if (folder.owner_id !== user.id) {
      return NextResponse.json({ error: "Only the owner can permanently delete this folder." }, { status: 403 });
    }
    let removed;
    try {
      removed = await permanentlyDeleteFolderTree(id,user.id);
    } catch {
      return NextResponse.json({error:"Could not finish deleting this folder. Refresh Trash and retry."},{status:500});
    }
    await logActivity(user.id, "delete_permanent", "folder", id, folder.name);
    return NextResponse.json({ ok: true, removed });
  } else {
    const file = await db.queryOne<{ id: string; name: string; owner_id: string; storage_key: string }>(
      "SELECT id, name, owner_id, storage_key FROM files WHERE id = ?",
      [id]
    );
    if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });
    if (file.owner_id !== user.id) {
      return NextResponse.json({ error: "Only the owner can permanently delete this file." }, { status: 403 });
    }
    try { await deleteBlob(file.storage_key,true); } catch {
      return NextResponse.json({error:"Storage could not delete this file. Please retry."},{status:502});
    }
    await db.execute("DELETE FROM share_links WHERE resource_type = 'file' AND resource_id = ?", [id]);
    await db.execute("DELETE FROM item_shares WHERE resource_type = 'file' AND resource_id = ?", [id]);
    const deleted=await db.queryOne("DELETE FROM files WHERE id = ? AND owner_id = ? RETURNING id", [id,user.id]);
    if (!deleted) return NextResponse.json({error:"File deletion not confirmed."},{status:409});
    await logActivity(user.id, "delete_permanent", "file", id, file.name);
    return NextResponse.json({ ok: true, removed:{files:[id],folders:[]} });
  }
}
