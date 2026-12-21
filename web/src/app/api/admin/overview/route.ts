import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const db = await getDb();

  const userStats = await db.queryOne<{ totalusers: number; totalquotabytes: number }>(
    "SELECT COUNT(*) as totalusers, COALESCE(SUM(storage_quota_bytes), 0) as totalquotabytes FROM users"
  );

  const fileStats = await db.queryOne<{
    totalfiles: number;
    totalusedbytes: number;
    trashedfiles: number;
  }>(
    `SELECT COUNT(*) as totalfiles,
            COALESCE(SUM(size_bytes), 0) as totalusedbytes,
            COALESCE(SUM(CASE WHEN trashed_at IS NOT NULL THEN 1 ELSE 0 END), 0) as trashedfiles
     FROM files`
  );

  const folderStats = await db.queryOne<{ totalfolders: number }>(
    "SELECT COUNT(*) as totalfolders FROM folders WHERE trashed_at IS NULL"
  );

  const linkStats = await db.queryOne<{ activelinks: number; totallinkdownloads: number }>(
    "SELECT COUNT(*) as activelinks, COALESCE(SUM(download_count), 0) as totallinkdownloads FROM share_links"
  );

  const breakdown = await db.queryOne<{
    imagesbytes: number;
    mediabytes: number;
    docsbytes: number;
    otherbytes: number;
  }>(
    `SELECT
       COALESCE(SUM(CASE WHEN mime_type LIKE 'image/%' THEN size_bytes ELSE 0 END), 0) as imagesbytes,
       COALESCE(SUM(CASE WHEN mime_type LIKE 'video/%' OR mime_type LIKE 'audio/%' THEN size_bytes ELSE 0 END), 0) as mediabytes,
       COALESCE(SUM(CASE WHEN mime_type LIKE 'text/%' OR mime_type = 'application/pdf' OR mime_type = 'application/json' THEN size_bytes ELSE 0 END), 0) as docsbytes,
       COALESCE(SUM(CASE WHEN mime_type NOT LIKE 'image/%' AND mime_type NOT LIKE 'video/%' AND mime_type NOT LIKE 'audio/%' AND mime_type NOT LIKE 'text/%' AND mime_type != 'application/pdf' AND mime_type != 'application/json' THEN size_bytes ELSE 0 END), 0) as otherbytes
     FROM files`
  );

  const securityEvents=await db.queryAll(`SELECT l.id,u.email,l.message,l.created_at FROM system_logs l JOIN users u ON u.id=l.user_id
    WHERE l.event IN ('login','incorrect_key','key_locked','appeal','admin_review','access_decision','password_changed','key_changed','device_removed')
    ORDER BY l.created_at DESC LIMIT 30`);
  const recentLogs = await db.queryAll(
    `SELECT a.id, a.action, a.resource_type, a.resource_id, a.resource_name, a.details, a.created_at,
            u.name as user_name, u.email as user_email
     FROM activity_logs a
     JOIN users u ON u.id = a.user_id
     ORDER BY a.created_at DESC
     LIMIT 60`
  );

  return NextResponse.json({
    metrics: {
      totalUsers: Number(userStats?.totalusers ?? 0),
      totalQuotaBytes: Number(userStats?.totalquotabytes ?? 0),
      totalFiles: Number(fileStats?.totalfiles ?? 0),
      totalUsedBytes: Number(fileStats?.totalusedbytes ?? 0),
      trashedFiles: Number(fileStats?.trashedfiles ?? 0),
      totalFolders: Number(folderStats?.totalfolders ?? 0),
      activeLinks: Number(linkStats?.activelinks ?? 0),
      totalLinkDownloads: Number(linkStats?.totallinkdownloads ?? 0),
    },
    breakdown: {
      imagesBytes: Number(breakdown?.imagesbytes ?? 0),
      mediaBytes: Number(breakdown?.mediabytes ?? 0),
      docsBytes: Number(breakdown?.docsbytes ?? 0),
      otherBytes: Number(breakdown?.otherbytes ?? 0),
    },
    securityEvents, recentLogs,
  });
}
