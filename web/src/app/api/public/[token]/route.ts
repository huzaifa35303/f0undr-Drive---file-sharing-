import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getValidShareLink, isFileWithinFolder, isSharePasswordValid, ShareLinkRow } from "@/lib/share-access";

function buildUnlockedPayload(link: ShareLinkRow, subfolderId: string | null) {
  const db = getDb();
  const owner = db.prepare("SELECT name, email FROM users WHERE id = ?").get(link.owner_id) as
    | { name: string; email: string }
    | undefined;

  if (link.resource_type === "file") {
    const file = db
      .prepare(
        "SELECT id, name, mime_type, size_bytes, created_at, updated_at, trashed_at FROM files WHERE id = ?"
      )
      .get(link.resource_id) as
      | {
          id: string;
          name: string;
          mime_type: string;
          size_bytes: number;
          created_at: string;
          updated_at: string;
          trashed_at: string | null;
        }
      | undefined;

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

  const rootFolder = db
    .prepare("SELECT id, name, trashed_at, updated_at FROM folders WHERE id = ?")
    .get(link.resource_id) as
    | { id: string; name: string; trashed_at: string | null; updated_at: string }
    | undefined;
  if (!rootFolder || rootFolder.trashed_at) {
    return { error: "Shared folder is no longer available.", status: 404 as const };
  }

  const activeFolderId =
    subfolderId && isFileWithinFolder(subfolderId, rootFolder.id) ? subfolderId : rootFolder.id;

  const folders = db
    .prepare(
      "SELECT id, name, updated_at FROM folders WHERE parent_id = ? AND trashed_at IS NULL ORDER BY name COLLATE NOCASE ASC"
    )
    .all(activeFolderId);
  const files = db
    .prepare(
      "SELECT id, name, mime_type, size_bytes, updated_at FROM files WHERE folder_id = ? AND trashed_at IS NULL ORDER BY updated_at DESC"
    )
    .all(activeFolderId);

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
  const check = getValidShareLink(token);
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
  const result = buildUnlockedPayload(link, subfolderId);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.data);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const check = getValidShareLink(token);
  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const body = (await req.json()) as { password?: string; folderId?: string | null };
  if (!isSharePasswordValid(check.link, body.password)) {
    return NextResponse.json({ error: "Incorrect share password." }, { status: 401 });
  }

  const result = buildUnlockedPayload(check.link, body.folderId ?? null);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result.data);
}
