import {checkHuman} from "@/lib/verification";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { deleteBlob } from "@/lib/storage";
import { logSystemEvent } from "@/lib/drive";

export async function PATCH(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as { marketingOptIn?: boolean; name?: string };
  const db = await getDb();

  if (typeof body.marketingOptIn === "boolean") {
    await db.execute("UPDATE users SET marketing_opt_in = ? WHERE id = ?", [
      body.marketingOptIn ? 1 : 0,
      user.id,
    ]);
    await logSystemEvent(
      user.id,
      body.marketingOptIn ? "email_opt_in" : "unsubscribe",
      body.marketingOptIn ? "Subscribed to optional updates" : "Unsubscribed from optional updates"
    );
  }

  if (typeof body.name === "string" && body.name.trim()) {
    await db.execute("UPDATE users SET name = ? WHERE id = ?", [body.name.trim(), user.id]);
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const proof=await req.json().catch(()=>null);
  if(!await checkHuman(proof?.human,"account-delete"))return NextResponse.json({error:"Human check failed. Try again."},{status:400});
  const db = await getDb();
  const files = await db.queryAll<{ storage_key: string }>(
    "SELECT storage_key FROM files WHERE owner_id = ?",
    [user.id]
  );
  for (const file of files) {
    await deleteBlob(file.storage_key);
  }

  await db.execute("DELETE FROM users WHERE id = ?", [user.id]);

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
