import { verificationMessage } from "./verificationMessage";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import { checkLimit } from "./verification";

function digest(id:string, purpose:string, code:string) {
  return createHmac("sha256", process.env.DRIVE_FLOW_SECRET!).update(JSON.stringify([id,purpose,code])).digest("hex");
}

export async function sendCode(email:string, purpose:string, id = randomUUID()) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.DRIVE_EMAIL_FROM;
  const unavailable = () => NextResponse.json({error:"Email delivery is unavailable. Contact the Drive administrator."},{status:503});
  if (!apiKey || !from || !process.env.DRIVE_FLOW_SECRET) return unavailable();
  if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))
    return NextResponse.json({error:"Enter a valid email address."},{status:400});
  if (!await checkLimit((purpose.startsWith("reset:")?"send-reset:":"send:")+email,3))
    return NextResponse.json({error:"Too many codes requested. Try again in 10 minutes."},{status:429});
  const code = String(randomInt(100000,1000000));
  const db = await getDb();
  await db.execute("INSERT INTO verification_challenges(id,purpose,answer,expires) VALUES(?,?,?,?)",[id,purpose,digest(id,purpose,code),Date.now()+600000]);
  const response = await fetch("https://api.resend.com/emails",{
    method:"POST", signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},
    body:JSON.stringify({from,to:[email],...verificationMessage(code,purpose.startsWith("reset:"),purpose.startsWith("change:"))})
  }).catch(()=>null);
  if (!response?.ok) {
    await db.execute("DELETE FROM verification_challenges WHERE id=?",[id]);
    return unavailable();
  }
  return NextResponse.json({emailChallenge:id,email},{status:202,headers:{"Cache-Control":"no-store"}});
}

export async function consumeCode(id:string, purpose:string, code:unknown) {
  if (!process.env.DRIVE_FLOW_SECRET || typeof id!=="string" || id.length!==36 || typeof code!=="string" || !/^\d{6}$/.test(code)) return false;
  if (!await checkLimit("mail-code:"+id,5)) return false;
  const db = await getDb();
  return !!await db.queryOne("DELETE FROM verification_challenges WHERE id=? AND purpose=? AND answer=? AND expires>? RETURNING id",[id,purpose,digest(id,purpose,code),Date.now()]);
}
