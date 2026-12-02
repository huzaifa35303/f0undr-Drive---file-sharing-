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
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
  const hasUsers = (countRow?.count ?? 0) > 0;

  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ user: null, usage: null, hasUsers }, { status: 200 });
  }
  const usage = getUserStorageUsage(user.id);
  return NextResponse.json({ user, usage, hasUsers });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "login" | "register" | "logout";
      email?: string;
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
        logSystemEvent(current.id, "logout", "Signed out of f0undr Drive");
      }
      if (token) deleteSessionByToken(token);
      const res = NextResponse.json({ ok: true });
      res.cookies.delete(SESSION_COOKIE_NAME);
      return res;
    }

    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const db = getDb();

    if (body.action === "register") {
      const name = (body.name ?? "").trim();
      if (!name) {
        return NextResponse.json({ error: "Full name is required." }, { status: 400 });
      }
      if (password.length < 8) {
        return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
      }
      if (!body.ageConfirmed) {
        return NextResponse.json(
          { error: "Age confirmation (13+ or parental consent) is required." },
          { status: 400 }
        );
      }
      if (!body.acceptedTerms) {
        return NextResponse.json(
          { error: "You must consent to the Privacy Policy, Terms of Service, and storage license." },
          { status: 400 }
        );
      }

      const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
      if (existing) {
        return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
      }

      const userCount = (db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number }).count;
      const assignedRole = userCount === 0 ? "admin" : "user";

      const userId = crypto.randomUUID();
      const now = new Date().toISOString();
      const quota = 5 * 1024 * 1024 * 1024;
      const marketingOptIn = body.marketingOptIn === true ? 1 : 0;

      db.prepare(
        `INSERT INTO users (id, email, name, password_hash, role, storage_quota_bytes, age_confirmed, accepted_terms_at, marketing_opt_in, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      ).run(userId, email, name, hashPassword(password), assignedRole, quota, now, marketingOptIn, now);

      logSystemEvent(userId, "account_created", `Registered ${assignedRole} account (${email})`);

      const session = createSession(userId);
      const user = {
        id: userId,
        email,
        name,
        role: assignedRole as "admin" | "user",
        storageQuotaBytes: quota,
        marketingOptIn: marketingOptIn === 1,
        createdAt: now,
      };
      const res = NextResponse.json(
        { user, token: session.token, usage: getUserStorageUsage(userId) },
        { status: 201 }
      );
      res.cookies.set(SESSION_COOKIE_NAME, session.token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        expires: new Date(session.expiresAt),
      });
      return res;
    }

    const row = db
      .prepare(
        "SELECT id, email, name, role, password_hash, storage_quota_bytes, marketing_opt_in, created_at FROM users WHERE email = ?"
      )
      .get(email) as
      | {
          id: string;
          email: string;
          name: string;
          role: string;
          password_hash: string;
          storage_quota_bytes: number;
          marketing_opt_in: number;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    logSystemEvent(row.id, "login", "Signed in to f0undr Drive");

    const session = createSession(row.id);
    const user = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role === "admin" ? ("admin" as const) : ("user" as const),
      storageQuotaBytes: row.storage_quota_bytes,
      marketingOptIn: row.marketing_opt_in === 1,
      createdAt: row.created_at,
    };
    const res = NextResponse.json({ user, token: session.token, usage: getUserStorageUsage(row.id) });
    res.cookies.set(SESSION_COOKIE_NAME, session.token, {
      httpOnly: true,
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
