import {recordUpload} from "@/lib/drive";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { getFolderAccess, getUserStorageUsage, logActivity, logSystemEvent } from "@/lib/drive";

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!user.storageChosen) return Response.json({ error: "Choose storage in Drive before uploading." }, { status: 403 });

  const body = (await req.json()) as {
    ownerId?: string;
    items?: Array<{
      fileId: string;
      storageKey: string;
      targetFolderId: string | null;
      name: string;
      mimeType: string;
      sizeBytes: number;
      sha256?: string;
    }>;
  };

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    return NextResponse.json({ error: "No completed items provided." }, { status: 400 });
  }

  const db = await getDb();
  const createdFiles: unknown[] = [];

  for (const item of items) {
    let targetOwnerId = user.id;
    if (item.targetFolderId) {
      const access = await getFolderAccess(user.id, item.targetFolderId);
      if (access !== "owner" && access !== "editor") {
        return NextResponse.json({ error: "No upload permission in target folder." }, { status: 403 });
      }
      const folder = await db.queryOne<{ owner_id: string }>(
        "SELECT owner_id FROM folders WHERE id = ?",
        [item.targetFolderId]
      );
      if (folder) targetOwnerId = folder.owner_id;
    }

    const usage = await getUserStorageUsage(targetOwnerId);
    if (!Number.isSafeInteger(item.sizeBytes) || item.sizeBytes < 0 || usage.usedBytes + item.sizeBytes > usage.quotaBytes) {
      return NextResponse.json({ error: "Invalid file size or storage limit exceeded." }, { status: 400 });
    }
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO files (id, owner_id, folder_id, name, mime_type, size_bytes, storage_key, sha256, is_starred, trashed_at, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)`,
      [
        item.fileId,
        targetOwnerId,
        item.targetFolderId,
        item.name,
        item.mimeType,
        item.sizeBytes,
        item.storageKey,
        item.sha256 ?? "r2-direct",
        now,
        now,
      ]
    );

    await recordUpload(targetOwnerId,item.fileId,item.name,item.targetFolderId,item.sha256??"",item.sizeBytes);
    await logActivity(user.id, "upload", "file", item.fileId, item.name, `${item.sizeBytes} bytes`);
    await logSystemEvent(user.id, "file_upload", `Uploaded ${item.name} (${item.sizeBytes} bytes)`);
    const row = await db.queryOne("SELECT *, 'owner' as access_role FROM files WHERE id = ?", [item.fileId]);
    createdFiles.push(row);
  }

  return NextResponse.json(
    { files: createdFiles, usage: await getUserStorageUsage(user.id) },
    { status: 201 }
  );
}
