import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { getFolderAccess, getUserStorageUsage, logActivity } from "@/lib/drive";
import { guessMimeType, saveUploadedBlob } from "@/lib/storage";

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    const rawFolderId = formData.get("folderId");
    const folderId = typeof rawFolderId === "string" && rawFolderId.trim() ? rawFolderId.trim() : null;

    let targetOwnerId = user.id;
    if (folderId) {
      const access = getFolderAccess(user.id, folderId);
      if (access !== "owner" && access !== "editor") {
        return NextResponse.json({ error: "No upload permission in this folder." }, { status: 403 });
      }
      const folder = getDb().prepare("SELECT owner_id FROM folders WHERE id = ?").get(folderId) as
        | { owner_id: string }
        | undefined;
      if (folder) targetOwnerId = folder.owner_id;
    }

    const uploadedEntries = formData.getAll("files").filter((entry): entry is File => entry instanceof File);
    if (uploadedEntries.length === 0) {
      return NextResponse.json({ error: "No files provided." }, { status: 400 });
    }

    const usage = getUserStorageUsage(targetOwnerId);
    const incomingBytes = uploadedEntries.reduce((sum, f) => sum + f.size, 0);
    if (usage.usedBytes + incomingBytes > usage.quotaBytes) {
      return NextResponse.json({ error: "Storage quota exceeded." }, { status: 413 });
    }

    const db = getDb();
    const createdFiles: unknown[] = [];

    for (const file of uploadedEntries) {
      const fileId = crypto.randomUUID();
      const safeName = file.name.split(/[\\/]/).pop() || "untitled";
      const mimeType = guessMimeType(safeName, file.type);
      const { storageKey, sizeBytes, sha256 } = await saveUploadedBlob(targetOwnerId, fileId, file);
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO files (id, owner_id, folder_id, name, mime_type, size_bytes, storage_key, sha256, is_starred, trashed_at, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)`
      ).run(fileId, targetOwnerId, folderId, safeName, mimeType, sizeBytes, storageKey, sha256, now, now);

      logActivity(user.id, "upload", "file", fileId, safeName, `${sizeBytes} bytes`);
      const row = db.prepare("SELECT *, 'owner' as access_role FROM files WHERE id = ?").get(fileId);
      createdFiles.push(row);
    }

    return NextResponse.json({ files: createdFiles, usage: getUserStorageUsage(user.id) }, { status: 201 });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "File upload failed." }, { status: 500 });
  }
}
