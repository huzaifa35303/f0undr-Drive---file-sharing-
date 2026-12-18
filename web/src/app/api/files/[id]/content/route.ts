import fs from "node:fs";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { logActivity, getFileAccess } from "@/lib/drive";
import {
  createPresignedDownloadUrl,
  isCloudStorageEnabled,
  readBlobStats,
} from "@/lib/storage";
import { getValidShareLink, isFileWithinFolder, isSharePasswordValid } from "@/lib/share-access";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = await getDb();

  const file = await db.queryOne<{
    id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
    storage_key: string;
    folder_id: string | null;
    trashed_at: string | null;
  }>(
    "SELECT id, name, mime_type, size_bytes, storage_key, folder_id, trashed_at FROM files WHERE id = ?",
    [id]
  );

  if (!file) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const shareToken = req.nextUrl.searchParams.get("shareToken");
  const sharePassword =
    req.headers.get("x-share-password") ?? req.nextUrl.searchParams.get("sharePassword");

  let authorized = false;
  if (shareToken) {
    const check = await getValidShareLink(shareToken);
    if ("link" in check) {
      const { link } = check;
      if (isSharePasswordValid(link, sharePassword) && !file.trashed_at) {
        if (link.resource_type === "file" && link.resource_id === file.id) {
          authorized = true;
        } else if (
          link.resource_type === "folder" &&
          (await isFileWithinFolder(file.folder_id, link.resource_id))
        ) {
          authorized = true;
        }
        if (authorized) {
          const download = req.nextUrl.searchParams.get("download") === "1";
          if (link.max_downloads && !download) return NextResponse.json({error:"Download only"}, {status:403});
          if (download) {
            const claimed = await db.queryOne("UPDATE share_links SET download_count = download_count + 1, last_access = ? WHERE id = ? AND (max_downloads IS NULL OR download_count < max_downloads) RETURNING id", [new Date().toISOString(),link.id]);
            if (!claimed) return NextResponse.json({error:"Download limit reached"}, {status:410});
            if (link.notify) await logActivity(link.owner_id,"link_download","file",file.id,file.name,"Public link download requested");
          }
          if (link.max_downloads && isCloudStorageEnabled()) {
            const url = await createPresignedDownloadUrl(file.storage_key,file.name,true);
            const upstream = await fetch(url,{cache:"no-store"});
            if (!upstream.ok) return new NextResponse(null,{status:502});
            return new NextResponse(upstream.body,{headers:{"Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),"Cache-Control":"no-store"}});
          }
        }
      }
    }
  }

  if (!authorized) {
    const user = await getRequestUser(req);
    if (user && (await getFileAccess(user.id, file.id))) {
      authorized = true;
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const download = req.nextUrl.searchParams.get("download") === "1";

  if (isCloudStorageEnabled()) {
    const signedUrl = await createPresignedDownloadUrl(file.storage_key, file.name, download);
    return NextResponse.redirect(signedUrl, 302);
  }

  const stats = readBlobStats(file.storage_key);
  if (!stats) {
    return NextResponse.json({ error: "File blob missing on disk." }, { status: 404 });
  }

  const encodedName = encodeURIComponent(file.name);
  const disposition = download
    ? `attachment; filename*=UTF-8''${encodedName}`
    : `inline; filename*=UTF-8''${encodedName}`;

  const rangeHeader = req.headers.get("range");
  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stats.size - 1) : stats.size - 1;
      if (start < stats.size && start <= end) {
        const chunkSize = end - start + 1;
        const stream = fs.createReadStream(stats.absPath, { start, end });
        return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
          status: 206,
          headers: {
            "Content-Type": file.mime_type,
            "Content-Range": `bytes ${start}-${end}/${stats.size}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(chunkSize),
            "Content-Disposition": disposition,
          },
        });
      }
    }
  }

  const stream = fs.createReadStream(stats.absPath);
  return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": file.mime_type,
      "Content-Length": String(stats.size),
      "Accept-Ranges": "bytes",
      "Content-Disposition": disposition,
      "Cache-Control": "private, max-age=60",
    },
  });
}
