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
  storageChosen?: boolean;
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

export async function createSession(userId: string, epoch = 0, device = "Drive"): Promise<{ token: string; expiresAt: string }> {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(token);
  const id = crypto.randomUUID();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.execute(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, epoch, device) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, userId, tokenHash, expires.toISOString(), now.toISOString(), epoch, device.slice(0,200)]
  );

  return { token, expiresAt: expires.toISOString() };
}

export async function deleteSessionByToken(token: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM sessions WHERE token_hash = ?", [sha256Hex(token)]);
}

export async function getUserFromToken(token: string | undefined | null): Promise<AuthUser | null> {
  if (!token) return null;
  const db = await getDb();
  const row = await db.queryOne<{
    id: string;
    email: string;
    name: string;
    role: string;
    storage_choice: string | null;
    storage_quota_bytes: number;
    marketing_opt_in: number;
    created_at: string;
    expires_at: string;
  }>(
    `SELECT u.id, u.email, u.name, u.role, u.storage_choice, u.storage_quota_bytes, u.marketing_opt_in, u.created_at, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND u.verified_email=u.email AND u.account_key_hash IS NOT NULL AND u.access_state='active' AND u.epoch=s.epoch`,
    [sha256Hex(token)]
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.execute("DELETE FROM sessions WHERE token_hash = ?", [sha256Hex(token)]);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === "admin" ? "admin" : "user",
    storageChosen: Boolean(row.storage_choice),
    storageQuotaBytes: Number(row.storage_quota_bytes),
    marketingOptIn: Number(row.marketing_opt_in) === 1,
    createdAt: row.created_at,
  };
}

export async function getRequestUser(req?: NextRequest): Promise<AuthUser | null> {
  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const bearerToken = authHeader.slice(7).trim();
      const user = await getUserFromToken(bearerToken);
      return user;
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
