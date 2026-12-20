import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getUserStorageUsage } from "@/lib/drive";

const fail = (error:string,status=400)=>NextResponse.json({error},{status});
export async function GET(){return Response.json({error:"Drive AI is unavailable."},{status:503})}

async function disabledGET(req:NextRequest){
  const user=await getRequestUser(req);
  if(!user)return fail("Sign in again",401);
  const db=await getDb();
  const args=[user.id];
  const [files,folders,links,activity,records,usage]=await Promise.all([
    db.queryAll<{id:string;folder_id:string|null}>("SELECT id,name,folder_id,mime_type,size_bytes,updated_at,sha256 FROM files WHERE owner_id=? AND trashed_at IS NULL ORDER BY updated_at DESC",args),
    db.queryAll<{id:string;name:string;parent_id:string|null}>("SELECT id,name,parent_id FROM folders WHERE owner_id=? AND trashed_at IS NULL",args),
    db.queryAll("SELECT id,resource_id,resource_type,expires_at,download_count,CASE WHEN password_hash IS NULL THEN 0 ELSE 1 END AS protected FROM share_links WHERE owner_id=? AND (expires_at IS NULL OR expires_at>?) AND (max_downloads IS NULL OR download_count<max_downloads)",[user.id,new Date().toISOString()]),
    db.queryAll("SELECT action,resource_name,created_at FROM activity_logs WHERE user_id=? AND created_at>=? ORDER BY created_at DESC LIMIT 100",[user.id,new Date(Date.now()-7*86400000).toISOString()]),
    db.queryAll("SELECT id,kind,payload,pinned,updated_at FROM assistant_records WHERE user_id=? ORDER BY pinned DESC,updated_at DESC",args),
    getUserStorageUsage(user.id)
  ]);
  const parents=new Map(folders.map(f=>[f.id,f.parent_id]));
  function visible(id:string|null){
    const seen=new Set<string>();
    while(id){
      if(seen.has(id)||!parents.has(id))return false;
      seen.add(id);
      id=parents.get(id)??null;
    }
    return true;
  }
  return NextResponse.json({files:files.filter(f=>visible(f.folder_id)),folders:folders.filter(f=>visible(f.id)),links,activity,records,usage,model:!!process.env.FOUNDR_AI_URL},{headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(){return Response.json({error:"Drive AI is unavailable."},{status:503})}

async function disabledPOST(req:NextRequest){
  const user=await getRequestUser(req);
  if(!user)return fail("Sign in again",401);
  const db=await getDb();
  const data=await req.json().catch(()=>null);
  if(!data||typeof data.id!=="string"||!/^[a-f0-9-]{36}$/.test(data.id))return fail("Invalid record");
  if(data.remove===true){
    await db.execute("DELETE FROM assistant_records WHERE user_id=? AND id=?",[user.id,data.id]);
    return NextResponse.json({ok:true});
  }
  const {kind,payload,pinned,id}=data;
  if(typeof payload!=="string"||!payload.trim()||payload.includes("\0"))return fail("Invalid content");
  if(kind==="chat"){
    let rows;
    try{rows=JSON.parse(payload)}catch{return fail("Invalid conversation")}
    if(payload.length>120000||!Array.isArray(rows)||!rows.length||rows.some(m=>!m||typeof m.content!=="string"||!["user","assistant"].includes(m.role)))return fail("Invalid or oversized conversation");
  }else if(kind!=="memory"||payload.length>500)return fail("Use 500 characters or fewer");
  const updated_at=new Date().toISOString();
  await db.execute(`INSERT INTO assistant_records(user_id,id,kind,payload,pinned,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(user_id,id) DO UPDATE SET payload=excluded.payload,pinned=excluded.pinned,updated_at=excluded.updated_at`,
    [user.id,id,kind,payload,pinned?1:0,updated_at]);
  return NextResponse.json({updated_at});
}
