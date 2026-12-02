import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const logs = await db.queryAll(
    `SELECT id, level, event, message, created_at
     FROM system_logs
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 100`,
    [user.id]
  );

  return NextResponse.json({ logs });
}

export async function DELETE(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  const all = req.nextUrl.searchParams.get("all") === "1";
  const db = await getDb();

  if (all) {
    await db.execute("DELETE FROM system_logs WHERE user_id = ?", [user.id]);
    return NextResponse.json({ ok: true });
  }

  if (id) {
    await db.execute("DELETE FROM system_logs WHERE id = ? AND user_id = ?", [id, user.id]);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Specify id or all=1 to delete logs." }, { status: 400 });
}
