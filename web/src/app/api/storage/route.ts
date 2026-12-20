import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getUserStorageUsage, logSystemEvent, expirePlan } from "@/lib/drive";

const GB = 1024 ** 3;
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function storage(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return fail("Sign in first.", 401);
  const review = req.method === "PATCH";
  if (review && user.role !== "admin") return fail("Admin access required.", 403);
  const body = await req.json().catch(() => null);
  const id = review ? body?.userId : user.id;
  if (typeof id !== "string" || (review && id === user.id)) return fail("Another admin must review this request.", 403);
  const db = await getDb();
  await expirePlan(id);
  const row = await db.queryOne<{storage_choice:string|null;storage_quota_bytes:number}>(
    "SELECT storage_choice, storage_quota_bytes FROM users WHERE id = ?", [id]);
  if (!row) return fail("Account not found.", 404);
  const previous = JSON.parse(row.storage_choice ?? "null");
  const result = async (choice: unknown) => Response.json({choice, usage: await getUserStorageUsage(id)});
  if (req.method === "GET") {
    const history=await db.queryAll<{payload:string}>("SELECT payload FROM storage_history WHERE user_id=? ORDER BY created_at DESC LIMIT 50",[id]);
    const groups=await db.queryAll<{category:string;bytes:number}>(`SELECT CASE
      WHEN trashed_at IS NOT NULL THEN 'Trash'
      WHEN mime_type LIKE 'image/%' THEN 'Images'
      WHEN mime_type LIKE 'video/%' THEN 'Video'
      WHEN mime_type LIKE 'audio/%' THEN 'Audio'
      WHEN mime_type LIKE 'text/%' OR mime_type LIKE '%pdf%' OR mime_type LIKE '%office%' THEN 'Documents'
      ELSE 'Other' END AS category, SUM(size_bytes) AS bytes FROM files WHERE owner_id=? GROUP BY 1 ORDER BY 2 DESC`,[id]);
    return Response.json({usage:await getUserStorageUsage(id),choice:previous,history:history.map(r=>JSON.parse(r.payload)),groups});
  }

  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const assign = review && body.action === "assign";
  const gb = review && !assign ? previous?.gb : body?.gb;
  let quota = Number(row.storage_quota_bytes);
  let choice;
  const now = new Date().toISOString();
  if(assign&&body.days!==undefined&&(!Number.isInteger(body.days)||body.days<1||body.days>3650||gb*GB<=quota))return fail("Temporary grants must increase storage for 1–3650 days.");
  if (assign) {
    if (!Number.isSafeInteger(gb) || gb < 1 || !Number.isSafeInteger(gb * GB)) return fail("Enter a positive whole number of GB.");
    if (previous?.status === "pending") return fail("Review the pending storage request first.",409);
    if (body.previousId !== (previous?.id ?? null) || body.previousBytes !== quota)
      return fail("Quota changed. Refresh the dashboard.",409);
    quota = gb * GB;
    choice = {id:crypto.randomUUID(),gb,status:"active",reason:"",adminReason:reason,reviewedBy:user.id,requestedAt:now,reviewedAt:now};
  } else if (review) {
    if (previous?.status !== "pending" || previous.id !== body.requestId)
      return fail("This request has changed. Refresh the dashboard.", 409);
    if (!["approved", "rejected"].includes(body.status)) return fail("Choose approve or reject.");
    choice = {...previous, status: body.status, adminReason: reason, reviewedBy: user.id, reviewedAt: now};
    if (body.status === "approved") quota = gb * GB;
  } else {
    if (previous?.status === "pending" || (body?.previousId ?? null) !== (previous?.id ?? null))
      return fail("Storage selection changed. Refresh to see the latest status.", 409);
    if (![1,5,25,100,500].includes(gb)) return fail("Select a storage size.");
    choice = {id: crypto.randomUUID(), gb, status: gb > 5 ? "pending" : "active",
      reason: gb > 5 ? reason : "", requestedAt: now};
    if (gb <= 5) quota = gb * GB;
  }
  if ((review || gb > 5) && (!reason || reason.length > 1000)) return fail("Enter a reason of 1 to 1,000 characters.");
  const updated = await db.queryOne(
    `UPDATE users SET storage_choice = ?, storage_quota_bytes = ?
     WHERE id = ? AND COALESCE(storage_choice, '') = ?
     AND (SELECT COALESCE(SUM(size_bytes), 0) FROM files WHERE owner_id = ?) + (SELECT COALESCE(SUM(bytes),0) FROM drive_vault WHERE owner=?) <= ?
     RETURNING id`,
    [JSON.stringify(choice), quota, id, row.storage_choice ?? "", id,id,
      review && !assign && body.status === "rejected" ? Number.MAX_SAFE_INTEGER : gb * GB]);
  if (!updated) return fail("Check that your files fit this plan, including Trash, then refresh and try again.", 409);
  if(assign&&body.days){
    await db.execute("INSERT INTO drive_limits(id,until_ms,base_bytes,temporary_bytes) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET until_ms=excluded.until_ms,base_bytes=COALESCE(CASE WHEN drive_limits.until_ms IS NOT NULL THEN drive_limits.base_bytes END,excluded.base_bytes),temporary_bytes=excluded.temporary_bytes",[id,Date.now()+body.days*86400000,Number(row.storage_quota_bytes),quota]);
  }else if(quota!==Number(row.storage_quota_bytes))await db.execute("UPDATE drive_limits SET until_ms=NULL WHERE id=?",[id]);
  if(previous)await db.execute("INSERT INTO storage_history (id,user_id,payload,created_at) VALUES (?,?,?,?)",[crypto.randomUUID(),id,row.storage_choice,now]);
  await logSystemEvent(id,"storage","Storage · "+gb+" GB "+choice.status+(review?" · "+reason:""));
  if(assign)await logSystemEvent(user.id,"admin_quota","Assigned "+gb+" GB to "+id);
  return result(choice);
}

export { storage as GET, storage as POST, storage as PATCH };
