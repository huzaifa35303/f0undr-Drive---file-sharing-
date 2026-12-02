import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { BLOBS_DIR } from "./db";

/**
 * Resolves a storage key inside BLOBS_DIR while blocking path traversal.
 */
export function resolveBlobPath(storageKey: string): string {
  const resolved = path.resolve(BLOBS_DIR, storageKey);
  const rootWithSep = BLOBS_DIR.endsWith(path.sep) ? BLOBS_DIR : `${BLOBS_DIR}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) {
    throw new Error("Invalid storage key path");
  }
  return resolved;
}

export async function saveUploadedBlob(
  ownerId: string,
  fileId: string,
  file: File
): Promise<{ storageKey: string; sizeBytes: number; sha256: string }> {
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, "");
  const storageKey = `${safeOwner}/${fileId}`;
  const absPath = resolveBlobPath(storageKey);

  fs.mkdirSync(path.dirname(absPath), { recursive: true });

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  fs.writeFileSync(absPath, buffer);
  return {
    storageKey,
    sizeBytes: buffer.byteLength,
    sha256,
  };
}

export function deleteBlob(storageKey: string): void {
  try {
    const absPath = resolveBlobPath(storageKey);
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch {
    // Ignore missing/invalid blob cleanup errors
  }
}

export function readBlobStats(storageKey: string): { absPath: string; size: number } | null {
  const absPath = resolveBlobPath(storageKey);
  if (!fs.existsSync(absPath)) return null;
  const stat = fs.statSync(absPath);
  return { absPath, size: stat.size };
}

export function guessMimeType(filename: string, providedType?: string): string {
  if (providedType && providedType !== "application/octet-stream") {
    return providedType;
  }
  const ext = path.extname(filename).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".json": "application/json",
    ".csv": "text/csv",
    ".ts": "text/typescript",
    ".tsx": "text/typescript",
    ".js": "text/javascript",
    ".jsx": "text/javascript",
    ".css": "text/css",
    ".html": "text/html",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".zip": "application/zip",
  };
  return map[ext] ?? "application/octet-stream";
}
