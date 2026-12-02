import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { getDb } from "./db";

export const SESSION_COOKIE_NAME = "fd_session";
const SESSION_TTL_DAYS = 14;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  storageQuotaBytes: number;
  marketingOptIn: boolean;
  createdAt: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(token);
  const id = crypto.randomUUID();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  db.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(id, userId, tokenHash, expires.toISOString(), now.toISOString());

  return { token, expiresAt: expires.toISOString() };
}

export function deleteSessionByToken(token: string): void {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256Hex(token));
}

export function getUserFromToken(token: string | undefined | null): AuthUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.storage_quota_bytes, u.marketing_opt_in, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(sha256Hex(token)) as
    | {
        id: string;
        email: string;
        name: string;
        role: string;
        storage_quota_bytes: number;
        marketing_opt_in: number;
        created_at: string;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256Hex(token));
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === "admin" ? "admin" : "user",
    storageQuotaBytes: row.storage_quota_bytes,
    marketingOptIn: row.marketing_opt_in === 1,
    createdAt: row.created_at,
  };
}

export async function getRequestUser(req?: NextRequest): Promise<AuthUser | null> {
  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const bearerToken = authHeader.slice(7).trim();
      const user = getUserFromToken(bearerToken);
      if (user) return user;
    }
    const reqCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (reqCookie) return getUserFromToken(reqCookie);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserFromToken(token);
}

export async function requireAdmin(req: NextRequest): Promise<AuthUser | null> {
  const user = await getRequestUser(req);
  if (!user || user.role !== "admin") return null;
  return user;
}
