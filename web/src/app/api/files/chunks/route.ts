import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { getUserStorageUsage } from "@/lib/drive";
import { getDb, BLOBS_DIR } from "@/lib/db";
import fs from "node:fs/promises";
import path from "node:path";
import { storeFiles } from "@/lib/store-files";

const busy = new Set<string>();
const max = 128 * 1024 * 1024;
const error = (message:string,status=400)=>NextResponse.json({error:message},{status});

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return error("Unauthorized",401);
  if (!user.storageChosen) return Response.json({ error: "Choose storage in Drive before uploading." }, { status: 403 });
  const nonce = req.nextUrl.searchParams.get("id") || "";
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(nonce)) return error("Invalid upload");
  const key = user.id + "-" + nonce;
  if (busy.has(user.id)) return error("Another transfer is saving. Retry shortly.",409);
  busy.add(user.id);
  try {
    const dir = path.resolve(BLOBS_DIR,"..","staging",user.id);
    try { await fs.mkdir(dir,{recursive:true}); }
    catch { return NextResponse.json({unsupported:true},{status:200}); }
    const dest = path.join(dir,key);
    const db = await getDb();
    const done = await db.queryOne("SELECT id FROM files WHERE id=? AND owner_id=?", [key,user.id]);
    if (done) return NextResponse.json({done:true});
    let used = 0;
    for (const name of await fs.readdir(dir)) {
      const p = path.join(dir,name);
      const stat = await fs.stat(p);
      if (Date.now()-stat.mtimeMs > 86400000) await fs.unlink(p);
      else used += stat.size;
    }
    const offset = await fs.stat(dest).then(s=>s.size,e=>{if(e.code==="ENOENT")return 0; throw e});
    const action = req.nextUrl.searchParams.get("action");
    if (action==="status") return NextResponse.json({offset});
    if (action==="cancel") {
      if (offset) await fs.unlink(dest);
      return NextResponse.json({offset:0});
    }
    if (action==="finish") {
      const {name,type,relativePath,size,folderId} = await req.json();
      if (!offset || offset!==size || typeof name!=="string" || typeof relativePath!=="string") return error("Incomplete upload");
      if (folderId && !await db.queryOne("SELECT id FROM folders WHERE id=? AND owner_id=? AND trashed_at IS NULL",[folderId,user.id])) return error("Choose an owned folder",403);
      const form = new FormData();
      form.append("files",new File([await fs.readFile(dest)],name,{type}));
      form.append("relativePaths",relativePath);
      if (folderId) form.append("folderId",folderId);
      const result = await storeFiles(user,form,key);
      if (result.ok) await fs.unlink(dest);
      return result;
    }
    const length = Number(req.headers.get("content-length"));
    if (!Number.isInteger(length) || length<1 || length>2097152 || offset+length>max) return error("Invalid chunk");
    if (Number(req.nextUrl.searchParams.get("offset"))!==offset) return error("Offset changed. Resume to continue.",409);
    const usage = await getUserStorageUsage(user.id);
    if (used+length>Math.min(max*2,usage.quotaBytes-usage.usedBytes)) return error("Insufficient staging space",413);
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length!==length) return error("Incomplete chunk");
    await fs.appendFile(dest,bytes);
    return NextResponse.json({offset:offset+length});
  } finally { busy.delete(user.id); }
}
