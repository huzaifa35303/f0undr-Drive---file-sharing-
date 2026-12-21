import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";

export const issuer = process.env.FOUNDR_ISSUER?.replace(/\/$/, "");
export const clientId = process.env.FOUNDR_CLIENT_ID;
export const identityCookie = "drive_identity";


export async function checkAccountsPassword(email: string, password: string, subject: string) {
  try {
    const response = await fetch("https://accounts.f0undrteam.site/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-f0undr-login": "drive" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 429) return "limited";
    if (!response.ok) return response.status >= 500 ? "unavailable" : "invalid";
    const result = await response.json();
    if (result.ok !== true || result.userId !== subject || result.verifiedEmail !== email) return "invalid";
    return result.mfaRequired === false ? "verified" : "mfa";
  } catch {
    return "unavailable";
  }
}

function signature(value: string) {
  return createHmac("sha256", process.env.DRIVE_FLOW_SECRET!).update(value).digest("base64url");
}

export function sealIdentity(token: string) {
  const value = (Date.now() + 600000) + ":" + token;
  return signature(value) + ":" + value;
}

export async function identity(req: NextRequest) {
  const cookie = req.cookies.get(identityCookie)?.value;
  if (!cookie || !process.env.DRIVE_FLOW_SECRET) return null;
  const [mac, expiry, token] = cookie.split(":");
  if (!Number.isFinite(Number(expiry)) || Number(expiry) < Date.now()) return null;
  const expected = Buffer.from(signature(expiry + ":" + token));
  if (Buffer.byteLength(mac) !== expected.length || !timingSafeEqual(Buffer.from(mac), expected)) return null;
  if (!issuer || !clientId || !token) return null;
  const response = await fetch(issuer + "/oauth/userinfo", {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const user = await response.json();
  if (typeof user.sub !== "string" || !user.sub || typeof user.email !== "string" || !user.email || user.email_verified !== true) return null;
  const email = user.email.trim().toLowerCase();
  const display = [user.name, user.display_name, user.full_name, user.preferred_username].find(
    value => typeof value === "string" && value.trim()
  );
  return { sub: user.sub, email, name: (display || email.split("@")[0]).trim().slice(0,80) as string };

}
