import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  if (req.nextUrl.searchParams.get("links") === "1") {
    const logs = await db.queryAll("SELECT id, action, resource_name FROM activity_logs WHERE user_id = ? AND action IN ('link_opened','link_download') ORDER BY created_at DESC LIMIT 1",[user.id]);
    const events=await db.queryAll(`SELECT id,message,created_at FROM system_logs
      WHERE user_id=? AND event IN ('announcement','comment','login','storage','duplicate','password_changed','key_changed','incorrect_key','access_decision','device_removed','version')
      UNION ALL SELECT id,action || ' · ' || resource_name AS message,created_at FROM activity_logs
      WHERE user_id=? AND action IN ('link_opened','link_download','organize','share')
      ORDER BY created_at DESC LIMIT 30`,[user.id,user.id]);
    return NextResponse.json({logs,events});
  }
  const logs = await db.queryAll(
    `SELECT id, action, resource_type, resource_id, resource_name, details, created_at
     FROM activity_logs
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 40`,
    [user.id]
  );

  return NextResponse.json({ logs });
}
