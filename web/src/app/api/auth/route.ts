import { securityNotice } from "@/lib/securityNotice";
import { consumeCode, sendCode } from "@/lib/emailVerification";
import { checkAccountsPassword, identity, identityCookie } from "@/lib/f0undr";
import { checkHuman, checkLimit, finishKey, issueStep, keyError } from "@/lib/verification";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  createSession,
  deleteSessionByToken,
  getRequestUser,
  hashPassword,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { getUserStorageUsage, logSystemEvent } from "@/lib/drive";

export async function GET(req: NextRequest) {
  const db = await getDb();
  const user = await getRequestUser(req);
  const hasUsers = !!user || !!(await db.queryOne("SELECT 1 FROM users LIMIT 1"));
  if (!user) {
    return NextResponse.json({ user: null, usage: null, hasUsers }, { status: 200 });
  }
  const usage = await getUserStorageUsage(user.id);
  return NextResponse.json({ user, usage, hasUsers });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(()=>({}))) as {
      federated?: boolean; linkIdentity?:boolean;
      action?: "login" | "register" | "logout" | "key";
      key?: string; confirmKey?: string; ticket?: string; human?: unknown;
      email?: string; emailChallenge?:string; code?:string;
      password?: string;
      name?: string;
      ageConfirmed?: boolean;
      acceptedTerms?: boolean;
      marketingOptIn?: boolean;
    };

    if (body.action === "logout") {
      const token =
        req.cookies.get(SESSION_COOKIE_NAME)?.value ??
        req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
      const current = await getRequestUser(req);
      if (current) {
        await logSystemEvent(current.id, "logout", "Signed out of f0undr Drive");
      }
      if (token) await deleteSessionByToken(token);
      const res = NextResponse.json({ ok: true });
      res.cookies.delete(SESSION_COOKIE_NAME);
      res.cookies.delete(identityCookie);
      return res;
    }

    const db = await getDb();
    const device = req.headers.get("user-agent")?.slice(0,200) || "Drive";
    let verifiedEpoch = 0;
    let verifiedId: string | null = null;
    const linking = body.linkIdentity === true;
    const provider = linking ? await identity(req) : null;
    if (linking && (!provider || (body.action !== "key" && (body.action !== "login" || body.federated !== true || !body.emailChallenge)))) {
      return NextResponse.json({error:"Restart verification with f0undr.",restart:true},{status:401});
    }
    const binding = provider ? "drive-link:"+JSON.stringify([provider.sub,provider.email]) : "";
    if (body.action === "key") {
      const result = await finishKey(body, binding);
      if ("error" in result) return NextResponse.json(result,{status:result.status});
      verifiedId = result.id; verifiedEpoch = result.epoch;
    } else if (body.action !== "login" && body.action !== "register") {
      return NextResponse.json({error:"Invalid sign-in request."},{status:400});
    }
    const federated = body.federated === true && !verifiedId;
    const account = federated ? provider ?? await identity(req) : null;
    if (federated && !account) return NextResponse.json({error:"Verify your f0undr email and start sign-in again."},{status:401});
    const email = account ? account.email : typeof body.email==="string" ? body.email.trim().toLowerCase() : "";
    const password = account ? crypto.randomBytes(48).toString("hex") : body.password ?? "";
    if (!verifiedId && (!email || typeof password!=="string" || !password || password.length>1024)) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const purpose = binding || (account ? "drive-enroll:"+JSON.stringify([account.sub,email]) : "mail:"+body.action+":"+email);
    const submitted = !verifiedId && (!account || linking || body.action==="register") && body.emailChallenge;
    if (!verifiedId) {
      if (submitted && !await consumeCode(submitted,purpose,body.code))
        return NextResponse.json({error:"Incorrect or expired code. After five attempts, request a new code."},{status:400});
      if (!account && !submitted && !await checkHuman(body.human,"auth")) return NextResponse.json({error:"Human check incorrect or expired. Try the new question."},{status:400});
      if (!await checkLimit("password:"+email,15)) return NextResponse.json({error:"Too many attempts. Try again in 10 minutes."},{status:429});
    }
    if (body.action === "register") {
      if (account && !submitted) return NextResponse.json({error:"Verify your Drive email first."},{status:400});
      const error=(body.key || body.confirmKey) ? keyError(body.key,body.confirmKey,password) : null;
      if(error)return NextResponse.json({error},{status:400});
      const name = account?.name ?? (body.name ?? "").trim();
      if (!name) {
        return NextResponse.json({ error: "Full name is required." }, { status: 400 });
      }
      if (password.length < 8) {
        return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
      }
      if (body.ageConfirmed !== true) {
        return NextResponse.json(
          { error: "Age confirmation (13+ or parental consent) is required." },
          { status: 400 }
        );
      }
      if (body.acceptedTerms !== true) {
        return NextResponse.json(
          { error: "You must consent to the Privacy Policy, Terms of Service, and storage license." },
          { status: 400 }
        );
      }

      const existing = await db.queryOne<{ id: string }>("SELECT id FROM users WHERE email = ?", [email]);
      if (existing) {
        if(account)return NextResponse.json({error:"Account already exists. Continue with f0undr again.",restart:true},{status:409});
        return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
      }

      if (!account && !submitted) return sendCode(email,purpose);
      const countRow = await db.queryOne<{ count: number }>("SELECT COUNT(*) as count FROM users");
      const userCount = Number(countRow?.count ?? 0);
      if (account && !userCount) return NextResponse.json({error:"Set up the Drive administrator first."},{status:409});
      const assignedRole = userCount === 0 ? "admin" : "user";

      const userId = crypto.randomUUID();
      const now = new Date().toISOString();
      const quota = 5 * 1024 * 1024 * 1024;
      const choice = account ? JSON.stringify({id:crypto.randomUUID(),gb:5,status:"active",reason:"",requestedAt:now}) : null;
      const marketingOptIn = body.marketingOptIn === true ? 1 : 0;

      await db.execute(
        `INSERT INTO users (storage_choice, verified_email, foundr_subject, id, email, name, password_hash, account_key_hash, key_changed, role, storage_quota_bytes, age_confirmed, accepted_terms_at, marketing_opt_in, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [choice, email, account?.sub ?? null, userId, email, name, hashPassword(password), body.key ? hashPassword(body.key) : null, body.key ? Date.now() : null, assignedRole, quota, now, marketingOptIn, now]
      );

      await logSystemEvent(userId, "account_created", `Registered ${assignedRole} account (${email})`);

      const session = await createSession(userId,0,device);
      const user = {
        id: userId,
        email,
        name,
        role: assignedRole as "admin" | "user",
        storageChosen: Boolean(choice),
        storageQuotaBytes: quota,
        marketingOptIn: marketingOptIn === 1,
        createdAt: now,
      };
      const res = NextResponse.json(
        { user, token: session.token, usage: await getUserStorageUsage(userId) },
        { status: 201 }
      );
      res.cookies.delete(identityCookie);
    res.cookies.set(SESSION_COOKIE_NAME, session.token, {
        httpOnly: true,
        secure: req.nextUrl.protocol === "https:",
        sameSite: "lax",
        path: "/",
        expires: new Date(session.expiresAt),
      });
      return res;
    }

    const row = await db.queryOne<{
      id: string;
      verified_email: string|null;
      foundr_subject: string|null;
      email: string;
      name: string;
      role: string;
      password_hash: string;
      account_key_hash: string|null;
      epoch: number; access_state: string; decision: string|null;
      storage_choice: string | null;
      storage_quota_bytes: number;
      marketing_opt_in: number;
      created_at: string;
    }>(
      "SELECT id, foundr_subject, verified_email, email, name, role, password_hash, account_key_hash, epoch, access_state, decision, storage_choice, storage_quota_bytes, marketing_opt_in, created_at FROM users WHERE " + (verifiedId ? "id = ?" : linking ? "email = ? AND foundr_subject IS NULL" : account ? "foundr_subject = ?" : "email = ?"),
      [verifiedId ?? (linking ? email : account?.sub ?? email)]
    );

    if(linking && !row) return NextResponse.json({error:"Account changed. Start again.",restart:true},{status:409});
    if(account&&!row){
      const existing=await db.queryOne<{foundr_subject:string|null}>("SELECT foundr_subject FROM users WHERE email=?",[account.email]);
      if(existing?.foundr_subject)return NextResponse.json({error:"Use the original linked account or your Drive password."},{status:409});
      const linkPurpose = "drive-link:"+JSON.stringify([account.sub,account.email]);
      const sent = await sendCode(account.email,existing ? linkPurpose : purpose);
      if (!sent.ok) return sent;
      return NextResponse.json({...await sent.json(),name:account.name,next:existing ? "link" : "register"},{status:202,headers:{"Cache-Control":"no-store"}});
    }

    const invalid = () => NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    if (!row) return invalid();
    if (!verifiedId && !account && !verifyPassword(password, row.password_hash)) {
      if (!row.foundr_subject || row.verified_email !== row.email) return invalid();
      const result = await checkAccountsPassword(row.email, password, row.foundr_subject);
      if (result === "limited") return NextResponse.json({error:"Too many attempts. Try again later."},{status:429});
      if (result === "unavailable") return NextResponse.json({error:"Accounts is unavailable. Please try again later."},{status:503});
      if (result === "mfa") return NextResponse.json({error:"Choose Continue with f0undr to complete two-step verification."},{status:403});
      if (result !== "verified") return invalid();
    }

    if (row.verified_email !== row.email) {
      if (verifiedId) return NextResponse.json({error:"Verify your email first.",restart:true},{status:401});
      if (!submitted && account?.email !== row.email) return sendCode(row.email,"mail:login:"+row.email);
      const updated = await db.queryOne<{epoch:number}>("UPDATE users SET verified_email=email, epoch=epoch+1 WHERE id=? AND email=? AND epoch=? RETURNING epoch",[row.id,row.email,row.epoch]);
      if (!updated) return NextResponse.json({error:"Please sign in again.",restart:true},{status:409});
      row.epoch=updated.epoch;
    }
    if(!verifiedId&&row.access_state==="blocked"){
      const resumed=await db.queryOne<{epoch:number}>("UPDATE users SET access_state='active',epoch=epoch+1,decision=NULL,appeal=NULL,failed_keys=0 WHERE id=? AND access_state='blocked' AND EXISTS(SELECT 1 FROM drive_limits WHERE id=? AND resume_ms<=?) RETURNING epoch",[row.id,row.id,Date.now()]);
      if(resumed){row.access_state="active";row.epoch=resumed.epoch;}
    }
    if (verifiedId && (verifiedEpoch !== row.epoch || row.access_state !== "active")) return NextResponse.json({error:"Sign in again.",restart:true},{status:401});
    if (!verifiedId && row.access_state !== "active") {
      const {ticket} = await issueStep(row);
      return NextResponse.json({error:"Account "+(row.access_state==="review"?"under review":"blocked")+". "+(row.decision||"Contact an administrator."),appealTicket:ticket},{status:423});
    }
    if (!verifiedId && row.account_key_hash) return NextResponse.json(await issueStep(row, binding),{status:202,headers:{"Cache-Control":"no-store"}});
    verifiedEpoch = row.epoch;
    await db.execute("DELETE FROM verification_limits WHERE id = ?",[crypto.createHash("sha256").update("password:"+row.email).digest("hex")]);
    const known=await db.queryOne("SELECT id FROM sessions WHERE user_id=? AND device=?",[row.id,device]);
    await logSystemEvent(row.id,"login",(known?"Signed in · ":"New device sign-in · ")+device);

    if(linking){
      const verified=provider;
      if(!verified||verified.email!==row.email)return NextResponse.json({error:"Account verification expired. Start again.",restart:true},{status:401});
      const linked=await db.queryOne("UPDATE users SET foundr_subject=? WHERE id=? AND foundr_subject IS NULL AND email=? AND epoch=? RETURNING id",[verified.sub,row.id,verified.email,verifiedEpoch]);
      if(!linked)return NextResponse.json({error:"Could not link this account. Start again.",restart:true},{status:409});
    }
    const session = await createSession(row.id,verifiedEpoch,device);
    const user = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role === "admin" ? ("admin" as const) : ("user" as const),
      storageChosen: Boolean(row.storage_choice),
      storageQuotaBytes: Number(row.storage_quota_bytes),
      marketingOptIn: Number(row.marketing_opt_in) === 1,
      createdAt: row.created_at,
    };
    const res = NextResponse.json({
      user,
      token: session.token,
      usage: await getUserStorageUsage(row.id),
    });
    securityNotice(req,res,row.email,row.id);
    res.cookies.delete(identityCookie);
    res.cookies.set(SESSION_COOKIE_NAME, session.token, {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      expires: new Date(session.expiresAt),
    });
    return res;
  } catch (err) {
    console.error("Auth error:", err);
    return NextResponse.json({ error: "Authentication request failed." }, { status: 500 });
  }
}
