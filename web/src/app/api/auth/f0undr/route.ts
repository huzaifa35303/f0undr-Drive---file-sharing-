import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { clientId, issuer, identityCookie, sealIdentity } from "@/lib/f0undr";

export async function GET(req: NextRequest) {
  const origin = process.env.NODE_ENV === "development" ? "http://localhost:3030" : process.env.NEXT_PUBLIC_APP_URL;
  if (origin && (!issuer || !clientId || !process.env.DRIVE_FLOW_SECRET)) return NextResponse.redirect(new URL("/?identity=offline",origin));
  if (!origin || !issuer || !clientId) return NextResponse.json({error:"Drive sign-in needs a registered f0undr client."},{status:503});
  const redirect_uri = new URL("/api/auth/f0undr",origin).href;
  const options = { httpOnly:true, secure:origin.startsWith("https:"), sameSite:"lax" as const, path:"/", maxAge:300 };
  const query = req.nextUrl.searchParams;
  const failure = NextResponse.redirect(new URL("/?identity=failed",origin));
  failure.cookies.delete("drive_flow");
  failure.cookies.delete(identityCookie);
  if (query.has("start")) {
    const verifier = randomBytes(48).toString("base64url");
    const state = randomBytes(32).toString("hex");
    const url = new URL(issuer + "/oauth/authorize");
    url.search = new URLSearchParams({client_id:clientId,redirect_uri,response_type:"code",scope:"openid email profile",state,
      code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}).toString();
    const response = NextResponse.redirect(url);
    response.cookies.set("drive_flow",state+"."+verifier,options);
    response.cookies.delete(identityCookie);
    return response;
  }
  const [state,verifier] = (req.cookies.get("drive_flow")?.value || "").split(".");
  const code = query.get("code");
  if (!state || !verifier || query.get("state") !== state || !code) return failure;
  try {
    const token = await fetch(issuer + "/oauth/token", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({client_id:clientId,code,code_verifier:verifier,redirect_uri,grant_type:"authorization_code"})
    });
    if (!token.ok) return failure;
    const {access_token} = await token.json();
    if (!access_token) return failure;
    const response = NextResponse.redirect(new URL("/?identity=ready",origin));
    response.cookies.delete("drive_flow");
    response.cookies.set(identityCookie,sealIdentity(access_token),{...options,maxAge:600});
    return response;
  } catch {
    return failure;
  }
}
