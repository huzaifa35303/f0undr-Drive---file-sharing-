import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const db = getDb();

  const userStats = db
    .prepare(
      "SELECT COUNT(*) as totalUsers, COALESCE(SUM(storage_quota_bytes), 0) as totalQuotaBytes FROM users"
    )
    .get() as { totalUsers: number; totalQuotaBytes: number };

  const fileStats = db
    .prepare(
      `SELECT COUNT(*) as totalFiles,
              COALESCE(SUM(size_bytes), 0) as totalUsedBytes,
              SUM(CASE WHEN trashed_at IS NOT NULL THEN 1 ELSE 0 END) as trashedFiles
       FROM files`
    )
    .get() as { totalFiles: number; totalUsedBytes: number; trashedFiles: number };

  const folderStats = db
    .prepare("SELECT COUNT(*) as totalFolders FROM folders WHERE trashed_at IS NULL")
    .get() as { totalFolders: number };

  const linkStats = db
    .prepare(
      "SELECT COUNT(*) as activeLinks, COALESCE(SUM(download_count), 0) as totalLinkDownloads FROM share_links"
    )
    .get() as { activeLinks: number; totalLinkDownloads: number };

  const breakdown = db
    .prepare(
      `SELECT
         SUM(CASE WHEN mime_type LIKE 'image/%' THEN size_bytes ELSE 0 END) as imagesBytes,
         SUM(CASE WHEN mime_type LIKE 'video/%' OR mime_type LIKE 'audio/%' THEN size_bytes ELSE 0 END) as mediaBytes,
         SUM(CASE WHEN mime_type LIKE 'text/%' OR mime_type = 'application/pdf' OR mime_type = 'application/json' THEN size_bytes ELSE 0 END) as docsBytes,
         SUM(CASE WHEN mime_type NOT LIKE 'image/%' AND mime_type NOT LIKE 'video/%' AND mime_type NOT LIKE 'audio/%' AND mime_type NOT LIKE 'text/%' AND mime_type != 'application/pdf' AND mime_type != 'application/json' THEN size_bytes ELSE 0 END) as otherBytes
       FROM files`
    )
    .get() as {
    imagesBytes: number | null;
    mediaBytes: number | null;
    docsBytes: number | null;
    otherBytes: number | null;
  };

  const recentLogs = db
    .prepare(
      `SELECT a.id, a.action, a.resource_type, a.resource_id, a.resource_name, a.details, a.created_at,
              u.name as user_name, u.email as user_email
       FROM activity_logs a
       JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC
       LIMIT 60`
    )
    .all();

  return NextResponse.json({
    metrics: {
      totalUsers: userStats.totalUsers,
      totalQuotaBytes: userStats.totalQuotaBytes,
      totalFiles: fileStats.totalFiles,
      totalUsedBytes: fileStats.totalUsedBytes,
      trashedFiles: fileStats.trashedFiles ?? 0,
      totalFolders: folderStats.totalFolders,
      activeLinks: linkStats.activeLinks,
      totalLinkDownloads: linkStats.totalLinkDownloads,
    },
    breakdown: {
      imagesBytes: breakdown.imagesBytes ?? 0,
      mediaBytes: breakdown.mediaBytes ?? 0,
      docsBytes: breakdown.docsBytes ?? 0,
      otherBytes: breakdown.otherBytes ?? 0,
    },
    recentLogs,
  });
}
