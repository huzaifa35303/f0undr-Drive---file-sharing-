export function verificationMessage(code: string, reset = false, change = false) {
  const heading = change ? "Confirm your password change" : reset ? "Reset your password" : "Verify your email";
  const instruction = change ? "Enter this code in Drive to change your password. If this wasn’t you, secure your account immediately." : reset ? "Enter this code in Drive to reset your password." : "Enter this code in Drive to verify your email.";
  const subject = change ? "Confirm your f0undr Drive password change" : reset ? "Reset your f0undr Drive password" : "Your f0undr Drive verification code";
  const text = [
    "f0undr Drive",
    instruction,
    code,
    "This code expires in 10 minutes. Never share it with anyone.",
    "If you didn’t request this code, you can ignore this email.",
  ].join("\n\n");

  return renderMessage(subject, text, "Your one-time code expires in 10 minutes.", `          <h1 style="margin:30px 0 8px;font-size:25px;line-height:32px;letter-spacing:-0.7px">${heading}</h1>
          <p style="margin:0 0 22px;color:#505056;font-size:15px;line-height:23px">${instruction}</p>
          <div dir="ltr" style="padding:18px 0;background:#f5f5f4;border:1px solid #e5e5e4;border-radius:12px;text-align:center;font:bold 36px/46px 'Courier New',monospace;letter-spacing:5px">${code}</div>
          <p style="margin:12px 0 26px;text-align:center;color:#505056;font-size:14px;line-height:21px">Expires in <strong>10 minutes</strong></p>
          <p style="margin:0;padding-top:20px;border-top:1px solid #e8e8e7;font-size:13px;line-height:21px;color:#606067">Never share this code with anyone, including f0undr support. If you didn’t request it, you can ignore this email.</p>
`);
}

function renderMessage(subject:string, text:string, preview:string, content:string) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f4;color:#19191b;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preview)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4">
    <tr><td align="center" style="padding:32px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e2e2e0;border-radius:18px">
        <tr><td align="left" style="padding:28px 7% 24px">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              <td width="44"><img src="https://drive.f0undrteam.site/drive-mail.png" alt="" width="34" height="34" style="display:block;border:0"></td>
              <td style="font-size:17px;font-weight:bold;letter-spacing:-0.4px">f0undr Drive</td>
            </tr>
          </table>
${content}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function escapeHtml(value:string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}

export function updateMessage(title:string, message:string) {
  const subject = title.trim() || "What’s new in Drive";
  const body = message.trim() || "Your update will appear here.";
  const unsubscribe = "https://drive.f0undrteam.site/unsubscribe";
  const note = "You subscribed to f0undr Drive updates.";
  const text = [subject,body,note,"Unsubscribe: "+unsubscribe].join("\n\n");
  return renderMessage(subject,text,body.slice(0,100),`
    <h1 style="margin:30px 0 12px;font-size:25px;line-height:32px;overflow-wrap:anywhere">${escapeHtml(subject)}</h1>
    <p style="margin:0 0 28px;font-size:15px;line-height:24px;overflow-wrap:anywhere">${escapeHtml(body).replaceAll("\n","<br>")}</p>
    <p style="margin:0;padding-top:18px;border-top:1px solid #e8e8e7;font-size:13px;line-height:21px;color:#606067">${note} <a style="color:#404046" href="${unsubscribe}">Unsubscribe</a></p>`);
}
