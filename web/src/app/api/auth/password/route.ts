import { securityNotice } from "@/lib/securityNotice";
import { randomUUID } from "node:crypto";
import { after, NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser, hashPassword, verifyPassword, sha256Hex } from "@/lib/auth";
import { checkHuman, checkLimit } from "@/lib/verification";
import { consumeCode, sendCode } from "@/lib/emailVerification";
import { logSystemEvent } from "@/lib/drive";

type Account = { id:string; email:string; password_hash:string; account_key_hash:string|null; epoch:number };
const scope = (row:Account) => "reset:"+sha256Hex(JSON.stringify([row.id,row.email,row.epoch,row.password_hash]));
const fail = (error:string,status=400,restart=false) => Response.json({error,restart},{status});

export async function POST(req:NextRequest) {
  const body = await req.json().catch(()=>null);
  if (!["request","reset","change"].includes(body?.action)) return fail("Invalid request.");
  const change = body.action==="change";
  const user = change ? await getRequestUser(req) : null;
  if (change && !user) return fail("Sign in again.",401);
  const email = user?.email ?? (typeof body.email==="string" ? body.email.trim().toLowerCase() : "");
  if (email.length>254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return fail("Enter a valid email address.");
  const db = await getDb();
  const account = () => db.queryOne<Account>("SELECT id,email,password_hash,account_key_hash,epoch FROM users WHERE email=?",[email]);
  if (body.action==="request") {
    if (!await checkHuman(body.human,"password-reset")) return fail("Please answer the new verification question.");
    if (!await checkLimit("reset-request:"+email,3)) return fail("Try again in 10 minutes.",429);
    const id = randomUUID();
    after(async()=>{
      const row = await account();
      if (row) {
        const sent = await sendCode(email,scope(row),id);
        if (!sent.ok) console.error("Reset email delivery failed",sent.status);
      }
    });
    return Response.json({emailChallenge:id},{status:202,headers:{"Cache-Control":"no-store"}});
  }
  const password = body.password;
  if (typeof password!=="string" || password.length<8 || password.length>1024) return fail("Use 8 to 1,024 characters.");
  if (password!==body.confirmPassword) return fail("The passwords don’t match.");
  const row = await account();
  if (change) {
    if (!row || row.id!==user?.id) return fail("Sign in again.",401);
    if (!await checkLimit("change-password:"+row.id,8)) return fail("Try again in 10 minutes.",429);
    if (typeof body.current!=="string" || body.current.length>1024 || !verifyPassword(body.current,row.password_hash)) return fail("Incorrect current password.");
    const purpose = "change:"+scope(row);
    if (!body.emailChallenge) return sendCode(row.email,purpose);
    if (!await consumeCode(body.emailChallenge,purpose,body.code))
      return fail("Incorrect or expired code. Request a new code after five attempts.");
  } else {
    if (!await checkLimit("reset-check:"+email,15)) return fail("Try again in 10 minutes.",429);
    const valid = await consumeCode(body.emailChallenge,row ? scope(row) : "reset:unknown",body.code);
    if (!valid || !row) return fail("Incorrect or expired code. Request a new code after five attempts.");
  }
  if (verifyPassword(password,row.password_hash) || (row.account_key_hash && verifyPassword(password,row.account_key_hash)))
    return fail("Choose a different password and request a fresh code.",400,true);
  const result = await db.queryOne("UPDATE users SET password_hash=?,epoch=epoch+1 WHERE id=? AND email=? AND password_hash=? AND epoch=? RETURNING id",
    [hashPassword(password),row.id,email,row.password_hash,row.epoch]);
  if (!result) return fail("Account changed. Please start again.",409,true);
  await logSystemEvent(row.id,"password_changed",change ? "Drive password changed" : "Drive password reset by email");
  const response = Response.json({ok:true});
  securityNotice(req,response,row.email,row.id,true);
  return response;
}
