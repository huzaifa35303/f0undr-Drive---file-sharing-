import {randomBytes,randomInt,randomUUID} from "node:crypto";
import {hashPassword,sha256Hex,verifyPassword} from "./auth";
import {logSystemEvent} from "./drive";
import {getDb} from "./db";

export async function checkLimit(scope:string,max:number){
  const db=await getDb();
  const now=Date.now();
  const id=sha256Hex(scope);
  const row=await db.queryOne<{attempts:number}>(`INSERT INTO verification_limits(id,attempts,expires) VALUES(?,1,?)
    ON CONFLICT(id) DO UPDATE SET
    attempts=CASE WHEN verification_limits.expires<=? THEN 1 ELSE verification_limits.attempts+1 END,
    expires=CASE WHEN verification_limits.expires<=? THEN excluded.expires ELSE verification_limits.expires END
    RETURNING attempts`,[id,now+600000,now,now]);
  return !!row&&row.attempts<=max;
}

export async function challenge(purpose:string){
  const db=await getDb();
  const now=Date.now();
  if(randomInt(10)===0){
    for(const table of ["verification_challenges","verification_limits","login_steps"])
      await db.execute("DELETE FROM "+table+" WHERE expires<=?",[now]);
  }
  const id=randomUUID(), a=randomInt(5,19),b=randomInt(2,10);
  await db.execute("INSERT INTO verification_challenges (id,purpose,answer,expires) VALUES(?,?,?,?)",[id,purpose,sha256Hex(id+":"+String(a+b)),now+300000]);
  return {id,question:a+" + "+b};
}

export async function checkHuman(proof:unknown,purpose:string){
  const p=proof as {id?:unknown;answer?:unknown}|null;
  if(typeof p?.id!=="string"||typeof p.answer!=="string"||p.id.length!==36||p.answer.length>10)return false;
  const db=await getDb();
  const row=await db.queryOne<{answer:string}>("DELETE FROM verification_challenges WHERE id=? AND purpose=? AND expires>? RETURNING answer",[p.id,purpose,Date.now()]);
  return row?.answer===sha256Hex(p.id+":"+p.answer.trim());
}

export function keyError(key:unknown,confirm:unknown,password:string){
  if(typeof key!=="string"||key.trim().length<12||key.length>128)return "Use 12 to 128 characters for your account key.";
  if(key!==confirm)return "Your account keys do not match.";
  if(key===password)return "Choose a key different from your password.";
  return "";
}

export async function issueStep(row:{id:string;password_hash:string;account_key_hash:string|null;epoch:number}){
  const ticket=randomBytes(32).toString("hex");
  const setup=!row.account_key_hash;
  const db=await getDb();
  await db.execute("INSERT INTO login_steps (digest,user_id,password_hash,setup,expires) VALUES(?,?,?,?,?)",[sha256Hex(ticket),row.id,sha256Hex(row.password_hash+":"+row.epoch),setup?1:0,Date.now()+300000]);
  return {ticket,setup};
}

export async function finishKey(body:{ticket?:string;key?:string;confirmKey?:string}){
  const expired={status:401,error:"Sign-in expired. Enter your password again.",restart:true};
  if(typeof body.ticket!=="string"||body.ticket.length!==64)return expired;
  const digest=sha256Hex(body.ticket);
  const db=await getDb();
  const row=await db.queryOne<{id:string;password_hash:string;account_key_hash:string|null;epoch:number;access_state:string;prior:string;setup:number}>(
    "SELECT u.id,u.epoch,u.access_state,u.password_hash,u.account_key_hash,t.password_hash AS prior,t.setup FROM login_steps t JOIN users u ON u.id=t.user_id WHERE t.digest=? AND t.expires>?",[digest,Date.now()]);
  if(!row || row.access_state!=="active" || sha256Hex(row.password_hash+":"+row.epoch)!==row.prior || Boolean(row.setup)!==!row.account_key_hash)return expired;
  const key=body.key;
  if(typeof key!=="string"||!key||key.length>128)return {status:400,error:"Enter your account key."};

  if(row.setup){
    const error=keyError(key,body.confirmKey,"");
    if(error)return {status:400,error};
    if(verifyPassword(key,row.password_hash))return {status:400,error:"Choose a key different from your password."};
  }else if(!row.account_key_hash||!verifyPassword(key,row.account_key_hash)){
    const locked=await failedKey(row.id,row.epoch);
    if(locked) return {status:423,error:"Three incorrect keys. Your account is under admin review.",appealTicket:body.ticket};
    return {status:401,error:"Incorrect account key. Three failures lock your account."};
  }
  const consumed=await db.queryOne("DELETE FROM login_steps WHERE digest=? AND expires>? RETURNING digest",[digest,Date.now()]);
  if(!consumed)return expired;
  if(row.setup){
    const updated=await db.queryOne("UPDATE users SET account_key_hash=?,key_changed=? WHERE id=? AND account_key_hash IS NULL AND password_hash=? RETURNING id",[hashPassword(key),Date.now(),row.id,row.password_hash]);
    if(!updated)return expired;
    await db.execute("DELETE FROM sessions WHERE user_id=?",[row.id]);
  }
  const ok=await db.queryOne("UPDATE users SET failed_keys=0 WHERE id=? AND epoch=? AND access_state='active' AND password_hash=? RETURNING id",[row.id,row.epoch,row.password_hash]);
  if(!ok)return expired;
  return {id:row.id,epoch:row.epoch};
}

export async function failedKey(id:string,epoch:number) {
  const db=await getDb();
  const row=await db.queryOne<{failed_keys:number}>(
    "UPDATE users SET failed_keys=failed_keys+1, access_state=CASE WHEN failed_keys>=2 THEN 'review' ELSE 'active' END, decision=NULL WHERE id=? AND epoch=? AND access_state='active' RETURNING failed_keys",[id,epoch]);
  if(!row)return true;
  const locked=row.failed_keys>=3;
  if(locked)await db.execute("DELETE FROM sessions WHERE user_id=?",[id]);
  await logSystemEvent(id,locked?"key_locked":"incorrect_key",locked?"Three failed keys. Admin review required.":"Incorrect key attempt "+row.failed_keys+" of 3","warn");
  return locked;
}
