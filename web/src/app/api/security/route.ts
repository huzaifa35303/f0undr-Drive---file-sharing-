import {NextRequest} from "next/server";
import {getDb} from "@/lib/db";
import {getRequestUser,hashPassword,verifyPassword,sha256Hex,SESSION_COOKIE_NAME} from "@/lib/auth";
import {failedKey,keyError} from "@/lib/verification";
import {logSystemEvent} from "@/lib/drive";

const week=7*86400000;
const fail=(error:string,status=400)=>Response.json({error},{status});
function current(req:NextRequest){
  const header=req.headers.get("authorization");
  return sha256Hex(header?.startsWith("Bearer ")?header.slice(7).trim():req.cookies.get(SESSION_COOKIE_NAME)?.value||"");
}

export async function GET(req:NextRequest){
  const user=await getRequestUser(req);
  if(!user)return fail("Sign in again.",401);
  const db=await getDb();
  const [account,devices,events]=await Promise.all([
    db.queryOne<{key_changed:number;enabled:number}>("SELECT key_changed, CASE WHEN account_key_hash IS NULL THEN 0 ELSE 1 END AS enabled FROM users WHERE id=?",[user.id]),
    db.queryAll("SELECT id,device,created_at,expires_at,CASE WHEN token_hash=? THEN 1 ELSE 0 END AS here FROM sessions WHERE user_id=? AND expires_at>? AND epoch=(SELECT epoch FROM users WHERE id=?) ORDER BY created_at DESC",[current(req),user.id,new Date().toISOString(),user.id]),
    db.queryAll("SELECT id,event,message,created_at FROM system_logs WHERE user_id=? AND event IN ('login','password_changed','key_changed','key_locked','incorrect_key','device_removed','access_decision','account_created') ORDER BY created_at DESC LIMIT 20",[user.id])
  ]);
  return Response.json({keyEnabled:!!Number(account?.enabled),nextChange:Number(account?.key_changed)+week,devices,events});
}

export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>null);
  const db=await getDb();
  const reason=typeof body?.reason==="string"?body.reason.trim():"";
  if(body?.action==="appeal"){
    if(!reason||reason.length>1000||typeof body.ticket!=="string")return fail("Enter a reason up to 1,000 characters.");
    const step=await db.queryOne<{user_id:string;password_hash:string}>("DELETE FROM login_steps WHERE digest=? AND expires>? RETURNING user_id,password_hash",[sha256Hex(body.ticket),Date.now()]);
    if(!step)return fail("Sign in again to request review.",401);
    const owner=await db.queryOne<{password_hash:string;epoch:number}>("SELECT password_hash,epoch FROM users WHERE id=?",[step.user_id]);
    if(!owner||sha256Hex(owner.password_hash+":"+owner.epoch)!==step.password_hash)return fail("Sign in again.",401);
    const saved=await db.queryOne("UPDATE users SET appeal=? WHERE id=? AND epoch=? AND access_state<>'active' AND appeal IS NULL RETURNING id",[reason,step.user_id,owner.epoch]);
    if(!saved)return fail("Request already pending or resolved.",409);
    await logSystemEvent(step.user_id,"appeal","Access review requested","warn");
    return Response.json({message:"Request sent to the administrator."});
  }
  const user=await getRequestUser(req);
  if(!user)return fail("Sign in again.",401);
  if(body?.action==="review"){
    if(user.role!=="admin"||body.id===user.id)return fail("Another administrator is required.",403);
    if(!reason||reason.length>1000||!["active","blocked"].includes(body.state)||typeof body.id!=="string"||!Number.isInteger(body.epoch))return fail("Provide a decision and reason.");
    if(body.days!==undefined&&(!Number.isInteger(body.days)||body.days<1||body.days>3650))return fail("Invalid duration.");
    const changed=await db.queryOne("UPDATE users SET access_state=?,decision=?,appeal=NULL,failed_keys=0,epoch=epoch+1 WHERE id=? AND epoch=? AND (access_state<>'active' OR ?='blocked') RETURNING id",[body.state,reason,body.id,body.epoch,body.state]);
    if(!changed)return fail("Refresh the review queue.",409);
    await db.execute("INSERT INTO drive_limits(id,resume_ms) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET resume_ms=excluded.resume_ms",[body.id,body.state==="blocked"&&body.days?Date.now()+body.days*86400000:null]);
    await logSystemEvent(body.id,"access_decision","Access "+body.state+" · "+reason);
    await logSystemEvent(user.id,"admin_review","Set "+body.id+" to "+body.state);
    return Response.json({message:"Decision saved."});
  }
  if(body?.action==="revoke"&&typeof body.id==="string"){
    const deleted=await db.queryOne("DELETE FROM sessions WHERE id=? AND user_id=? AND token_hash<>? RETURNING id",[body.id,user.id,current(req)]);
    if(!deleted)return fail("Device unavailable.",404);
    await logSystemEvent(user.id,"device_removed","Signed out another device");
    return Response.json({message:"Device signed out."});
  }
  if(!["enable","change","disable"].includes(body?.action))return fail("Unknown action.");
  const row=await db.queryOne<{password_hash:string;account_key_hash:string|null;key_changed:number;epoch:number}>("SELECT password_hash,account_key_hash,key_changed,epoch FROM users WHERE id=?",[user.id]);
  if(!row || Boolean(row.account_key_hash)===(body.action==="enable"))return fail("Refresh your security settings.",409);
  if(body.action==="change" && Date.now()<Number(row.key_changed)+week)return fail("You can change your key once every seven days.",409);
  if(row.account_key_hash){
    if(typeof body.old!=="string"||!body.old||body.old.length>128)return fail("Enter your current key.");
    if(!verifyPassword(body.old,row.account_key_hash)){
      const locked=await failedKey(user.id,row.epoch);
      return fail(locked?"Account under review. Sign in to appeal.":"Incorrect current key.",locked?423:400);
    }
  }
  const removing=body.action==="disable";
  let hash:string|null=null;
  if(!removing){
    const error=keyError(body.key,body.confirmKey,"");
    if(error)return fail(error);
    if(body.key===body.old)return fail("Choose a different key.");
    if(verifyPassword(body.key,row.password_hash))return fail("Choose a key different from your password.");
    hash=hashPassword(body.key);
  }
  const updated=await db.queryOne("UPDATE users SET account_key_hash=?,key_changed=?,failed_keys=0,epoch=epoch+1 WHERE id=? AND epoch=? AND access_state='active' RETURNING id",[hash,removing?null:Date.now(),user.id,row.epoch]);
  if(!updated)return fail("Sign in again.",409);
  await logSystemEvent(user.id,"key_changed",(removing?"Key disabled":body.action==="enable"?"Key enabled":"Key changed")+". All devices signed out.");
  return Response.json({message:"Key updated. Sign in again."});
}
