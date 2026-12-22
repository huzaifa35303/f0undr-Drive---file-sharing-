import { createHmac } from "node:crypto";
import { after, type NextRequest, type NextResponse } from "next/server";

export function securityNotice(request: NextRequest, response: NextResponse | Response, email: string, id: string, changed = false) {
  const from = process.env.DRIVE_EMAIL_FROM;
  const secret = process.env.DRIVE_FLOW_SECRET;
  const apiKey = process.env.RESEND_API_KEY;
  if (!from || !apiKey || !secret || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return;
  const device = request.headers.get("user-agent")?.slice(0,200) || "Unknown browser";
  const digest = createHmac("sha256",secret).update("known-browser:"+id+":"+device).digest("hex");
  const name = "drive_known";
  if (!changed && request.cookies.get(name)?.value === digest) return;
  if (!changed && "cookies" in response) {
    response.cookies.set(name,digest,{httpOnly:true,secure:request.nextUrl.protocol==="https:",sameSite:"lax",maxAge:7776000,path:"/"});
  }
  const heading = changed ? "Your password changed" : "Sign-in from an unfamiliar browser";
  const time = new Date().toUTCString();
  const message = changed ? "Your f0undr Drive password was updated." : "We detected a sign-in to f0undr Drive from a browser we did not recognize. This can also happen after clearing cookies.";
  const text = message+" "+time+" If this was not you, reset your password and review your devices at https://drive.f0undrteam.site/";
  const html = '<div style="font:15px/1.6 Arial,sans-serif;max-width:480px;margin:auto;padding:24px;background:white;color:#18181b;border:1px solid #dedede;border-radius:18px"><strong>f0undr Drive</strong><h2>'+heading+'</h2><p>'+message+'</p><p>'+time+'</p><p>If this was not you, reset your password and sign out unfamiliar devices.</p><a style="background:#18181b;color:white;padding:12px 20px;display:inline-block;border-radius:9px;text-decoration:none" href="https://drive.f0undrteam.site/">Review security</a></div>';
  after(async ()=>{
    try {
      const result = await fetch("https://api.resend.com/emails",{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+apiKey,
          "Idempotency-Key":(changed?"password-":"device-")+digest+"-"+Math.floor(Date.now()/(changed?60000:3600000))},
        body:JSON.stringify({from,to:[email],subject:heading+" · f0undr Drive",html,text})
      });
      if(!result.ok) console.error("Security email failed",result.status);
    }catch{console.error("Security email unavailable")}
  });
}
