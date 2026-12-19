import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { ensureNestedFolder, getFolderAccess, getUserStorageUsage } from "@/lib/drive";
import {
  buildStorageKey,
  createPresignedUploadUrl,
  guessMimeType,
  isCloudStorageEnabled,
} from "@/lib/storage";

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!user.storageChosen) return Response.json({ error: "Choose storage in Drive before uploading." }, { status: 403 });

  if (!isCloudStorageEnabled()) {
    return NextResponse.json({ mode: "direct" });
  }

  const body = (await req.json()) as {
    folderId?: string | null;
    items?: Array<{ name: string; sizeBytes: number; mimeType?: string; relativePath?: string }>;
  };

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    return NextResponse.json({ error: "No files specified." }, { status: 400 });
  }

  const db = await getDb();
  const folderId = body.folderId ?? null;
  let targetOwnerId = user.id;

  if (folderId) {
    const access = await getFolderAccess(user.id, folderId);
    if (access !== "owner" && access !== "editor") {
      return NextResponse.json({ error: "No upload permission in this folder." }, { status: 403 });
    }
    const folder = await db.queryOne<{ owner_id: string }>(
      "SELECT owner_id FROM folders WHERE id = ?",
      [folderId]
    );
    if (folder) targetOwnerId = folder.owner_id;
  }

  const usage = await getUserStorageUsage(targetOwnerId);
  const incomingBytes = items.reduce((sum, item) => sum + Math.max(0, Number(item.sizeBytes || 0)), 0);
  if (usage.usedBytes + incomingBytes > usage.quotaBytes) {
    return NextResponse.json({ error: "Storage quota exceeded." }, { status: 413 });
  }

  const folderCache = new Map<string, string>();
  const uploads: Array<{
    fileId: string;
    uploadUrl: string;
    storageKey: string;
    targetFolderId: string | null;
    name: string;
    mimeType: string;
    sizeBytes: number;
  }> = [];

  for (const item of items) {
    const safeName = (item.name || "untitled").split(/[\\/]/).pop() || "untitled";
    const pathParts = (item.relativePath || "").split("/").filter(Boolean);
    const dirSegments = pathParts.length > 1 ? pathParts.slice(0, -1) : [];
    const targetFolderId = await ensureNestedFolder(targetOwnerId, folderId, dirSegments, folderCache);

    const fileId = crypto.randomUUID();
    const mimeType = guessMimeType(safeName, item.mimeType);
    const storageKey = buildStorageKey(targetOwnerId, fileId);
    const uploadUrl = await createPresignedUploadUrl(storageKey, mimeType);

    uploads.push({
      fileId,
      uploadUrl,
      storageKey,
      targetFolderId,
      name: safeName,
      mimeType,
      sizeBytes: Math.max(0, Number(item.sizeBytes || 0)),
    });
  }

  return NextResponse.json({ mode: "presigned", ownerId: targetOwnerId, uploads });
}
