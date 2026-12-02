import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { deleteBlob } from "@/lib/storage";
import { logSystemEvent } from "@/lib/drive";

export async function PATCH(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as { marketingOptIn?: boolean; name?: string };
  const db = getDb();

  if (typeof body.marketingOptIn === "boolean") {
    db.prepare("UPDATE users SET marketing_opt_in = ? WHERE id = ?").run(
      body.marketingOptIn ? 1 : 0,
      user.id
    );
    logSystemEvent(
      user.id,
      body.marketingOptIn ? "email_opt_in" : "unsubscribe",
      body.marketingOptIn ? "Subscribed to optional updates" : "Unsubscribed from optional updates"
    );
  }

  if (typeof body.name === "string" && body.name.trim()) {
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(body.name.trim(), user.id);
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const files = db.prepare("SELECT storage_key FROM files WHERE owner_id = ?").all(user.id) as Array<{
    storage_key: string;
  }>;
  for (const file of files) {
    deleteBlob(file.storage_key);
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(user.id);

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
