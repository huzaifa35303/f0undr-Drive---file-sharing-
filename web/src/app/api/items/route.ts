import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import {
  getBreadcrumbs,
  getFolderAccess,
  getUserStorageUsage,
  logActivity,
} from "@/lib/drive";

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!user.storageChosen) return NextResponse.json({ error: "Choose storage in Drive first." }, { status: 403 });
  const db = await getDb();
  const { searchParams } = req.nextUrl;
  const section = searchParams.get("section") ?? "my-drive";
  const folderId = searchParams.get("folderId") || null;
  const q = (searchParams.get("q") ?? "").trim();

  let folders: Promise<unknown[]> = Promise.resolve([]);
  let files: Promise<unknown[]> = Promise.resolve([]);
  let breadcrumbs: ReturnType<typeof getBreadcrumbs> = Promise.resolve([]);

  if (q) {
    const like = `%${q.toLowerCase()}%`;
    folders = db.queryAll(
      `SELECT f.*, 'owner' as access_role FROM folders f
       LEFT JOIN folder_descriptions d ON d.item_id = f.id
       WHERE f.owner_id = ? AND f.trashed_at IS NULL AND (LOWER(f.name) LIKE ? OR LOWER(d.description) LIKE ? OR LOWER(f.tags) LIKE ?)
       ORDER BY LOWER(f.name) ASC`,
      [user.id, like, like, like]
    );
    files = db.queryAll(
      `SELECT f.*, 'owner' as access_role FROM files f
       LEFT JOIN file_descriptions d ON d.item_id = f.id
       WHERE f.owner_id = ? AND f.trashed_at IS NULL AND (LOWER(f.name) LIKE ? OR LOWER(d.description) LIKE ? OR LOWER(f.tags) LIKE ?)
       ORDER BY f.updated_at DESC`,
      [user.id, like, like, like]
    );
  } else if (section === "starred") {
    folders = db.queryAll(
      `SELECT *, 'owner' as access_role FROM folders
       WHERE owner_id = ? AND is_starred = 1 AND trashed_at IS NULL
       ORDER BY LOWER(name) ASC`,
      [user.id]
    );
    files = db.queryAll(
      `SELECT *, 'owner' as access_role FROM files
       WHERE owner_id = ? AND is_starred = 1 AND trashed_at IS NULL
       ORDER BY updated_at DESC`,
      [user.id]
    );
  } else if (section === "recent") {
    files = db.queryAll(
      `SELECT *, 'owner' as access_role FROM files
       WHERE owner_id = ? AND trashed_at IS NULL
       ORDER BY COALESCE((SELECT opened FROM drive_opens o WHERE o.owner=files.owner_id AND o.file_id=files.id),updated_at) DESC LIMIT 50`,
      [user.id]
    );
  } else if (section === "trash") {
    folders = db.queryAll(
      `SELECT *, 'owner' as access_role FROM folders
       WHERE owner_id = ? AND trashed_at IS NOT NULL
       ORDER BY trashed_at DESC`,
      [user.id]
    );
    files = db.queryAll(
      `SELECT *, 'owner' as access_role FROM files
       WHERE owner_id = ? AND trashed_at IS NOT NULL
       ORDER BY trashed_at DESC`,
      [user.id]
    );
  } else if (section === "shared") {
    if (folderId) {
      const access = await getFolderAccess(user.id, folderId);
      if (!access) {
        return NextResponse.json({ error: "Folder not found or access denied." }, { status: 403 });
      }
      folders = db.queryAll(
        `SELECT *, ? as access_role FROM folders
         WHERE parent_id = ? AND trashed_at IS NULL
         ORDER BY LOWER(name) ASC`,
        [access, folderId]
      );
      files = db.queryAll(
        `SELECT *, ? as access_role FROM files
         WHERE folder_id = ? AND trashed_at IS NULL
         ORDER BY updated_at DESC`,
        [access, folderId]
      );
      breadcrumbs = getBreadcrumbs(user.id, folderId);
    } else {
      folders = db.queryAll(
        `SELECT f.*, s.permission as access_role, u.name as shared_by_name, u.email as shared_by_email
         FROM item_shares s
         JOIN folders f ON f.id = s.resource_id
         JOIN users u ON u.id = s.owner_id
         WHERE s.resource_type = 'folder' AND s.shared_with_user_id = ? AND f.trashed_at IS NULL
         ORDER BY s.created_at DESC`,
        [user.id]
      );
      files = db.queryAll(
        `SELECT f.*, s.permission as access_role, u.name as shared_by_name, u.email as shared_by_email
         FROM item_shares s
         JOIN files f ON f.id = s.resource_id
         JOIN users u ON u.id = s.owner_id
         WHERE s.resource_type = 'file' AND s.shared_with_user_id = ? AND f.trashed_at IS NULL
         ORDER BY s.created_at DESC`,
        [user.id]
      );
    }
  } else {
    if (folderId) {
      const access = await getFolderAccess(user.id, folderId);
      if (!access) {
        return NextResponse.json({ error: "Folder not found or access denied." }, { status: 403 });
      }
      folders = db.queryAll(
        `SELECT *, ? as access_role FROM folders
         WHERE parent_id = ? AND trashed_at IS NULL
         ORDER BY LOWER(name) ASC`,
        [access, folderId]
      );
      files = db.queryAll(
        `SELECT *, ? as access_role FROM files
         WHERE folder_id = ? AND trashed_at IS NULL
         ORDER BY updated_at DESC`,
        [access, folderId]
      );
      breadcrumbs = getBreadcrumbs(user.id, folderId);
    } else {
      folders = db.queryAll(
        `SELECT *, 'owner' as access_role FROM folders
         WHERE owner_id = ? AND parent_id IS NULL AND trashed_at IS NULL
         ORDER BY LOWER(name) ASC`,
        [user.id]
      );
      files = db.queryAll(
        `SELECT *, 'owner' as access_role FROM files
         WHERE owner_id = ? AND folder_id IS NULL AND trashed_at IS NULL
         ORDER BY updated_at DESC`,
        [user.id]
      );
    }
  }

  const [folderRows,fileRows,trail,usage]=await Promise.all([
    folders, files, breadcrumbs, getUserStorageUsage(user.id)
  ]);
  async function addDescriptions(type:"file"|"folder", rows:unknown[]){
    const owned=(rows as Array<{id:string;owner_id:string;description?:string}>).filter(row=>row.owner_id===user!.id);
    for(let i=0;i<owned.length;i+=400){
      const batch=owned.slice(i,i+400);
      const notes=await db.queryAll<{item_id:string;description:string}>(
        "SELECT item_id,description FROM "+type+"_descriptions WHERE item_id IN ("+batch.map(()=>"?").join(",")+")",
        batch.map(row=>row.id)
      );
      const text=new Map(notes.map(note=>[note.item_id,note.description]));
      for(const row of batch)row.description=text.get(row.id)??"";
    }
  }
  await Promise.all([addDescriptions("folder",folderRows),addDescriptions("file",fileRows)]);
  return NextResponse.json({folders:folderRows,files:fileRows,breadcrumbs:trail,usage},
    {headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as { name?: string; parentId?: string | null };
  const name = (body.name ?? "").trim();
  const parentId = body.parentId ?? null;

  if (!name) {
    return NextResponse.json({ error: "Folder name is required." }, { status: 400 });
  }

  if (!user.storageChosen) return NextResponse.json({ error: "Choose storage in Drive first." }, { status: 403 });
  const db = await getDb();
  let ownerId = user.id;
  if (parentId) {
    const access = await getFolderAccess(user.id, parentId);
    if (access !== "owner" && access !== "editor") {
      return NextResponse.json({ error: "You do not have permission to create folders here." }, { status: 403 });
    }
    const parentRow = await db.queryOne<{ owner_id: string }>(
      "SELECT owner_id FROM folders WHERE id = ?",
      [parentId]
    );
    if (parentRow) ownerId = parentRow.owner_id;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO folders (id, owner_id, parent_id, name, is_starred, trashed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, NULL, ?, ?)`,
    [id, ownerId, parentId, name, now, now]
  );

  await logActivity(user.id, "create_folder", "folder", id, name);
  const folder = await db.queryOne("SELECT *, 'owner' as access_role FROM folders WHERE id = ?", [id]);
  return NextResponse.json({ folder }, { status: 201 });
}
