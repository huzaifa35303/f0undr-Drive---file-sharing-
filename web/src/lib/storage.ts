import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { BLOBS_DIR } from "./db";

const globalForS3 = globalThis as typeof globalThis & {
  __f0undrDriveS3?: S3Client;
};

export function isCloudStorageEnabled(): boolean {
  return Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY &&
      process.env.S3_ENDPOINT
  );
}

function getS3Client(): S3Client {
  if (!globalForS3.__f0undrDriveS3) {
    globalForS3.__f0undrDriveS3 = new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
      },
      forcePathStyle: true,
    });
  }
  return globalForS3.__f0undrDriveS3;
}

export function resolveBlobPath(storageKey: string): string {
  const resolved = path.resolve(BLOBS_DIR, storageKey);
  const rootWithSep = BLOBS_DIR.endsWith(path.sep) ? BLOBS_DIR : `${BLOBS_DIR}${path.sep}`;
  if (!resolved.startsWith(rootWithSep)) {
    throw new Error("Invalid storage key path");
  }
  return resolved;
}

export function buildStorageKey(ownerId: string, fileId: string): string {
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `${safeOwner}/${fileId}`;
}

export async function createPresignedUploadUrl(
  storageKey: string,
  mimeType: string
): Promise<string> {
  const client = getS3Client();
  const cmd = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET!,
    Key: storageKey,
    ContentType: mimeType,
  });
  return getSignedUrl(client, cmd, { expiresIn: 900 });
}

export async function createPresignedDownloadUrl(
  storageKey: string,
  filename: string,
  download: boolean
): Promise<string> {
  const client = getS3Client();
  const encodedName = encodeURIComponent(filename);
  const disposition = download
    ? `attachment; filename*=UTF-8''${encodedName}`
    : `inline; filename*=UTF-8''${encodedName}`;
  const cmd = new GetObjectCommand({
    Bucket: process.env.S3_BUCKET!,
    Key: storageKey,
    ResponseContentDisposition: disposition,
  });
  return getSignedUrl(client, cmd, { expiresIn: 300 });
}

export async function saveUploadedBlob(
  ownerId: string,
  fileId: string,
  file: File,
  mimeType: string
): Promise<{ storageKey: string; sizeBytes: number; sha256: string }> {
  const storageKey = buildStorageKey(ownerId, fileId);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  if (isCloudStorageEnabled()) {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: storageKey,
        Body: buffer,
        ContentType: mimeType,
      })
    );
  } else {
    const absPath = resolveBlobPath(storageKey);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buffer);
  }

  return {
    storageKey,
    sizeBytes: buffer.byteLength,
    sha256,
  };
}

export async function deleteBlob(storageKey: string): Promise<void> {
  try {
    if (isCloudStorageEnabled()) {
      const client = getS3Client();
      await client.send(
        new DeleteObjectCommand({
          Bucket: process.env.S3_BUCKET!,
          Key: storageKey,
        })
      );
      return;
    }
    const absPath = resolveBlobPath(storageKey);
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch {
    return;
  }
}

export function readBlobStats(storageKey: string): { absPath: string; size: number } | null {
  if (isCloudStorageEnabled()) return null;
  const absPath = resolveBlobPath(storageKey);
  if (!fs.existsSync(absPath)) return null;
  const stat = fs.statSync(absPath);
  return { absPath, size: stat.size };
}

export async function readTextBlob(storageKey: string, maxBytes = 1200): Promise<string | null> {
  if (isCloudStorageEnabled()) {
    try {
      const client = getS3Client();
      const res = await client.send(
        new GetObjectCommand({
          Bucket: process.env.S3_BUCKET!,
          Key: storageKey,
          Range: `bytes=0-${maxBytes - 1}`,
        })
      );
      if (!res.Body) return null;
      return await res.Body.transformToString("utf8");
    } catch {
      return null;
    }
  }
  const stats = readBlobStats(storageKey);
  if (!stats) return null;
  return fs.readFileSync(stats.absPath, "utf8").slice(0, maxBytes);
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
