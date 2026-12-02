import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const logs = db
    .prepare(
      `SELECT id, level, event, message, created_at
       FROM system_logs
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(user.id);

  return NextResponse.json({ logs });
}

export async function DELETE(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = req.nextUrl.searchParams.get("id");
  const all = req.nextUrl.searchParams.get("all") === "1";
  const db = getDb();

  if (all) {
    db.prepare("DELETE FROM system_logs WHERE user_id = ?").run(user.id);
    return NextResponse.json({ ok: true });
  }

  if (id) {
    db.prepare("DELETE FROM system_logs WHERE id = ? AND user_id = ?").run(id, user.id);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Specify id or all=1 to delete logs." }, { status: 400 });
}
