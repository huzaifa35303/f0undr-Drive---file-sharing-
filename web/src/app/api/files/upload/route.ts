import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { getFolderAccess, getUserStorageUsage, logActivity, logSystemEvent } from "@/lib/drive";
import { guessMimeType, saveUploadedBlob } from "@/lib/storage";

function ensureNestedFolder(
  ownerId: string,
  rootParentId: string | null,
  dirSegments: string[],
  cache: Map<string, string>
): string | null {
  if (dirSegments.length === 0) return rootParentId;
  const db = getDb();
  let currentParentId = rootParentId;

  for (const segment of dirSegments) {
    const cleanSegment = segment.trim();
    if (!cleanSegment || cleanSegment === "." || cleanSegment === "..") continue;

    const cacheKey = `${currentParentId ?? "root"}::${cleanSegment}`;
    const cachedId = cache.get(cacheKey);
    if (cachedId) {
      currentParentId = cachedId;
      continue;
    }

    const existing = (
      currentParentId
        ? db
            .prepare(
              "SELECT id FROM folders WHERE owner_id = ? AND parent_id = ? AND name = ? AND trashed_at IS NULL"
            )
            .get(ownerId, currentParentId, cleanSegment)
        : db
            .prepare(
              "SELECT id FROM folders WHERE owner_id = ? AND parent_id IS NULL AND name = ? AND trashed_at IS NULL"
            )
            .get(ownerId, cleanSegment)
    ) as { id: string } | undefined;

    if (existing) {
      cache.set(cacheKey, existing.id);
      currentParentId = existing.id;
      continue;
    }

    const newId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO folders (id, owner_id, parent_id, name, is_starred, trashed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, NULL, ?, ?)`
    ).run(newId, ownerId, currentParentId, cleanSegment, now, now);

    cache.set(cacheKey, newId);
    currentParentId = newId;
  }

  return currentParentId;
}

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
    const relativePaths = formData.getAll("relativePaths").map((v) => (typeof v === "string" ? v : ""));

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
    const folderCache = new Map<string, string>();

    for (let i = 0; i < uploadedEntries.length; i++) {
      const file = uploadedEntries[i];
      const relPath = relativePaths[i] || "";
      const pathParts = relPath.split("/").filter(Boolean);
      const dirSegments = pathParts.length > 1 ? pathParts.slice(0, -1) : [];
      const targetFolderId = ensureNestedFolder(targetOwnerId, folderId, dirSegments, folderCache);

      const fileId = crypto.randomUUID();
      const safeName = file.name.split(/[\\/]/).pop() || "untitled";
      const mimeType = guessMimeType(safeName, file.type);
      const { storageKey, sizeBytes, sha256 } = await saveUploadedBlob(targetOwnerId, fileId, file);
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO files (id, owner_id, folder_id, name, mime_type, size_bytes, storage_key, sha256, is_starred, trashed_at, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)`
      ).run(fileId, targetOwnerId, targetFolderId, safeName, mimeType, sizeBytes, storageKey, sha256, now, now);

      logActivity(user.id, "upload", "file", fileId, safeName, `${sizeBytes} bytes`);
      logSystemEvent(user.id, "file_upload", `Uploaded ${safeName} (${sizeBytes} bytes)`);
      const row = db.prepare("SELECT *, 'owner' as access_role FROM files WHERE id = ?").get(fileId);
      createdFiles.push(row);
    }

    return NextResponse.json({ files: createdFiles, usage: getUserStorageUsage(user.id) }, { status: 201 });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "File upload failed." }, { status: 500 });
  }
}
