import { logActivity } from "@/lib/drive";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getValidShareLink, isFileWithinFolder, isSharePasswordValid, ShareLinkRow } from "@/lib/share-access";

async function opened(link: ShareLinkRow) {
  const db = await getDb();
  await db.execute("UPDATE share_links SET views = views + 1, last_access = ? WHERE id = ?", [new Date().toISOString(), link.id]);
  if (link.notify) await logActivity(link.owner_id,"link_opened",link.resource_type,link.resource_id,"Public link", "Link " + link.id.slice(0,8) + " opened");
}

async function buildUnlockedPayload(link: ShareLinkRow, subfolderId: string | null) {
  const db = await getDb();
  const owner = await db.queryOne<{ name: string; email: string }>(
    "SELECT name, email FROM users WHERE id = ?",
    [link.owner_id]
  );

  if (link.resource_type === "file") {
    const file = await db.queryOne<{
      id: string;
      name: string;
      mime_type: string;
      size_bytes: number;
      created_at: string;
      updated_at: string;
      trashed_at: string | null;
    }>(
      "SELECT id, name, mime_type, size_bytes, created_at, updated_at, trashed_at FROM files WHERE id = ?",
      [link.resource_id]
    );

    if (!file || file.trashed_at) {
      return { error: "Shared file is no longer available.", status: 404 as const };
    }
    return {
      status: 200 as const,
      data: {
        locked: false,
        resourceType: "file",
        permission: link.permission,
        expiresAt: link.expires_at,
        ownerName: owner?.name ?? "Workspace Member",
        file,
      },
    };
  }

  const rootFolder = await db.queryOne<{
    id: string;
    name: string;
    trashed_at: string | null;
    updated_at: string;
  }>("SELECT id, name, trashed_at, updated_at FROM folders WHERE id = ?", [link.resource_id]);

  if (!rootFolder || rootFolder.trashed_at) {
    return { error: "Shared folder is no longer available.", status: 404 as const };
  }

  const activeFolderId =
    subfolderId && (await isFileWithinFolder(subfolderId, rootFolder.id))
      ? subfolderId
      : rootFolder.id;

  const folders = await db.queryAll(
    "SELECT id, name, updated_at FROM folders WHERE parent_id = ? AND trashed_at IS NULL ORDER BY LOWER(name) ASC",
    [activeFolderId]
  );
  const files = await db.queryAll(
    "SELECT id, name, mime_type, size_bytes, updated_at FROM files WHERE folder_id = ? AND trashed_at IS NULL ORDER BY updated_at DESC",
    [activeFolderId]
  );

  return {
    status: 200 as const,
    data: {
      locked: false,
      resourceType: "folder",
      permission: link.permission,
      expiresAt: link.expires_at,
      ownerName: owner?.name ?? "Workspace Member",
      rootFolder,
      activeFolderId,
      folders,
      files,
    },
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const check = await getValidShareLink(token);
  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const { link } = check;
  const suppliedPassword = req.headers.get("x-share-password");
  if (link.password_hash && !isSharePasswordValid(link, suppliedPassword)) {
    return NextResponse.json({
      locked: true,
      resourceType: link.resource_type,
      expiresAt: link.expires_at,
    });
  }

  const subfolderId = req.nextUrl.searchParams.get("folderId");
  const result = await buildUnlockedPayload(link, subfolderId);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  await opened(check.link);
  return NextResponse.json({...result.data, downloadsOnly: !!check.link.max_downloads});
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const check = await getValidShareLink(token);
  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const body = (await req.json()) as { password?: string; folderId?: string | null };
  if (!isSharePasswordValid(check.link, body.password)) {
    return NextResponse.json({ error: "Incorrect share password." }, { status: 401 });
  }

  const result = await buildUnlockedPayload(check.link, body.folderId ?? null);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  await opened(check.link);
  return NextResponse.json({...result.data, downloadsOnly: !!check.link.max_downloads});
}
