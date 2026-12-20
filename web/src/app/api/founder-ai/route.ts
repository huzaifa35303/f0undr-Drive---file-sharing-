import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { getUserStorageUsage } from "@/lib/drive";
import { formatBytes } from "@/lib/format";
import { readTextBlob } from "@/lib/storage";

function parseSseOrText(raw: string): string {
  if (!raw.includes("data:")) return raw.trim();
  let assembled = "";
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) continue;
    try {
      const parsed = JSON.parse(trimmed.slice(5).trim()) as {
        event?: string;
        text?: string;
        answer?: string;
      };
      if (parsed.event === "token" && parsed.text) {
        assembled += parsed.text;
      } else if (parsed.event === "done" && (parsed.answer || parsed.text) && !assembled) {
        assembled = parsed.answer || parsed.text || "";
      }
    } catch {
      continue;
    }
  }
  return assembled.trim();
}

export async function POST(){return Response.json({error:"Drive AI is unavailable."},{status:503})}

async function disabledPOST(req: NextRequest){
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(()=>null)) as {
    message?: string;
    stream?: boolean;
    general?: boolean;
    language?: string;
    history?: Array<{ role: "user" | "assistant"; content: string }>;
  };

  const question = typeof body?.message==="string" ? body.message.trim() : "";
  if (!question) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  if (body.general) {
    const base=process.env.FOUNDR_AI_URL;
    if (!base) return NextResponse.json({error:"AI server is not configured."},{status:503});
    const history=Array.isArray(body.history)?body.history.filter(m=>m && (m.role==="user"||m.role==="assistant") && typeof m.content==="string").slice(-16).map(m=>({role:m.role,content:m.content.slice(0,2000)})):[];
    const language=body.language==="Urdu"||body.language==="Roman Urdu"?body.language:"English";
    try {
      const response=await fetch(base.replace(/\/$/,"")+"/api/chat",{
        method:"POST",headers:{"Content-Type":"application/json"},
        signal:AbortSignal.any([req.signal,AbortSignal.timeout(60000)]),
        body:JSON.stringify({messages:[{role:"system",content:"Reply conversationally in "+language+"."},...history,{role:"user",content:question.slice(0,4000)}],stream:true,webSearch:false})
      });
      if(response.ok&&response.body){
        if(response.headers.get("content-type")?.includes("text/event-stream"))return new NextResponse(response.body,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-store, no-transform"}});
        const reply=parseSseOrText(await response.text());
        if(reply)return NextResponse.json({reply});
      }
    } catch {}
    return NextResponse.json({error:"AI server unavailable"},{status:503});
  }

  const db = await getDb();
  const usage = await getUserStorageUsage(user.id);
  const files = await db.queryAll<{
    id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
    storage_key: string;
    is_starred: number;
    updated_at: string;
  }>(
    `SELECT id, name, mime_type, size_bytes, storage_key, is_starred, updated_at
     FROM files WHERE owner_id = ? AND trashed_at IS NULL
     ORDER BY updated_at DESC LIMIT 100`,
    [user.id]
  );

  const folders = await db.queryAll<{ id: string; name: string; updated_at: string }>(
    "SELECT id, name, updated_at FROM folders WHERE owner_id = ? AND trashed_at IS NULL ORDER BY updated_at DESC LIMIT 100",
    [user.id]
  );

  const trashedRow = await db.queryOne<{ c: number }>(
    "SELECT COUNT(*) as c FROM files WHERE owner_id = ? AND trashed_at IS NOT NULL",
    [user.id]
  );
  const trashedCount = Number(trashedRow?.c ?? 0);

  const shareLinks = await db.queryAll<{
    token: string;
    resource_type: string;
    permission: string;
    download_count: number;
    resource_name: string;
  }>(
    `SELECT l.token, l.resource_type, l.permission, l.download_count, COALESCE(f.name, d.name, 'Item') as resource_name
     FROM share_links l
     LEFT JOIN files f ON l.resource_type = 'file' AND f.id = l.resource_id
     LEFT JOIN folders d ON l.resource_type = 'folder' AND d.id = l.resource_id
     WHERE l.owner_id = ?
     ORDER BY l.created_at DESC LIMIT 20`,
    [user.id]
  );


  let reply = "";

  const externalAiUrl = process.env.FOUNDR_AI_URL;
  if (externalAiUrl) {
    try {
      const upstream = await fetch(`${externalAiUrl.replace(/\/$/, "")}/api/chat`, {
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(60000)]),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            ...(body.history ?? []),
            {
              role: "user",
              content: `[f0undr Drive context for ${user.name}: ${files.length} files, ${folders.length} folders, ${formatBytes(usage.usedBytes)} used of ${formatBytes(usage.quotaBytes)}] ${question}`,
            },
          ],
        }),
      });
      if (upstream.ok) {
        if (body.stream && upstream.body && upstream.headers.get("content-type")?.includes("text/event-stream")) {
          return new NextResponse(upstream.body,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-store, no-transform","X-Accel-Buffering":"no"}});
        }
        const parsed = parseSseOrText(await upstream.text());
        if (parsed) {
          return NextResponse.json({ reply: parsed, source: "f0undr-ai-server" });
        }
      }
    } catch {
      reply = "";
    }
  }

  if (body.stream) return NextResponse.json({ error: "AI service unavailable" }, {status:503});
  const firstName = user.name.split(/\s+/)[0] || "there";
  const qLower = question.toLowerCase();

  if (/\b(fuck|shit|bitch|asshole|idiot|stupid|dumb|wtf)\b/i.test(question)) {
    reply =
      "I'm here to help whenever you're ready. Let me know if you need to find a file, check your storage quota, inspect share links, or manage your f0undr Drive workspace.";
  } else if (/^(hi|hey|hello|helo|yo|sup|salam|assalam|good\s+(morning|afternoon|evening)|how\s+are\s+you)\b[!.? ]*$/i.test(question)) {
    reply = `Hi ${firstName}! How can I help with your Drive today? You currently have ${files.length} ${files.length === 1 ? "file" : "files"} and ${folders.length} ${folders.length === 1 ? "folder" : "folders"} (${formatBytes(usage.usedBytes)} used).`;
  } else if (/^(thanks|thank you|thx|ok|okay|cool|nice|great|bye)\b[!.? ]*$/i.test(question)) {
    reply = "Happy to help. Let me know if you need anything else in your Drive.";
  } else if (/\b(who are you|what are you|your name|about you)\b/i.test(question)) {
    reply =
      "I'm f0undr AI, your built-in workspace assistant for f0undr Drive by f0undr Team. I can search your files and folders, summarize text documents, check storage usage, and review active share links.";
  } else if (/\b(storage|quota|space|usage|gb|mb|size|capacity)\b/i.test(question)) {
    const pct = Math.round((usage.usedBytes / Math.max(usage.quotaBytes, 1)) * 100);
    reply = `You are using **${formatBytes(usage.usedBytes)}** of your **${formatBytes(usage.quotaBytes)}** quota (${pct}%) across ${usage.fileCount} active ${usage.fileCount === 1 ? "file" : "files"} and ${folders.length} ${folders.length === 1 ? "folder" : "folders"}${trashedCount > 0 ? ` (${trashedCount} in Trash)` : ""}.`;
  } else if (/\b(share|shared|link|links|public)\b/i.test(question)) {
    if (shareLinks.length === 0) {
      reply =
        "You have no active public share links right now. Click the Share button on any file or folder to generate a link with optional password protection or expiry.";
    } else {
      const lines = shareLinks
        .slice(0, 6)
        .map(
          (l) =>
            `- **${l.resource_name}** (${l.resource_type}, ${l.permission}) — \`/s/${l.token}\` (${l.download_count} downloads)`
        );
      reply = `Active public share links (${shareLinks.length}):\n${lines.join("\n")}`;
    }
  } else if (/\b(founder|f0undr|team|contact|support|email|whatsapp|discord|help)\b/i.test(question)) {
    reply = [
      "**f0undr Drive** (`https://drive.f0undrteam.site`) is operated by **f0undr Team (f0undr)**:",
      "- Website: https://f0undrteam.site",
      "- Email: huzaifa.f0undr@gmail.com",
      "- WhatsApp / Phone: +92 344 6789261",
      "- Discord: king_huzaifa001",
      "- Order Portal: https://order.f0undrteam.site/",
    ].join("\n");
  } else if (/\b(privacy|terms|refund|cookie|delete|legal|unsubscribe)\b/i.test(question)) {
    reply =
      "Legal policies are linked in the footer (`/privacy`, `/terms`, `/refund`, `/cookie-policy`). You can manage email preferences at `/unsubscribe` or delete your account and stored data under **Account & Privacy** in the sidebar.";
  } else if (/\b(read|summarize|summary|open|content|inside)\b/i.test(question)) {
    const targetFile = files.find((f) =>
      question
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length > 2 && f.name.toLowerCase().includes(w))
    );
    if (targetFile) {
      if (targetFile.mime_type.startsWith("text/") || targetFile.mime_type === "application/json") {
        const rawText = await readTextBlob(targetFile.storage_key, 900);
        reply = rawText
          ? `Preview of **${targetFile.name}** (${formatBytes(targetFile.size_bytes)}):\n\`\`\`\n${rawText}\n\`\`\``
          : `Found **${targetFile.name}** (${formatBytes(targetFile.size_bytes)}). Click it in your Drive grid to preview or download.`;
      } else {
        reply = `Found **${targetFile.name}** (${formatBytes(targetFile.size_bytes)}, ${targetFile.mime_type}). Click it in your Drive grid to open the inline preview or download it.`;
      }
    } else {
      reply =
        files.length === 0
          ? "Your Drive does not have any uploaded files yet."
          : `Which file would you like me to inspect? Your latest files are: ${files
              .slice(0, 4)
              .map((f) => f.name)
              .join(", ")}.`;
    }
  } else {
    const tokens = qLower.split(/\s+/).filter((t) => t.length > 1);
    const matchedFiles = files.filter(
      (f) =>
        f.name.toLowerCase().includes(qLower) ||
        f.mime_type.toLowerCase().includes(qLower) ||
        tokens.some((tok) => f.name.toLowerCase().includes(tok))
    );
    const matchedFolders = folders.filter(
      (d) => d.name.toLowerCase().includes(qLower) || tokens.some((tok) => d.name.toLowerCase().includes(tok))
    );

    if (matchedFiles.length > 0 || matchedFolders.length > 0) {
      const lines: string[] = [];
      for (const d of matchedFolders.slice(0, 4)) {
        lines.push(`- Folder: **${d.name}**`);
      }
      for (const f of matchedFiles.slice(0, 6)) {
        lines.push(`- File: **${f.name}** (${formatBytes(f.size_bytes)})`);
      }
      reply = `Found ${matchedFolders.length + matchedFiles.length} matching item(s):\n${lines.join("\n")}`;
    } else if (/\b(list|files|folders|all|everything|recent|workspace)\b/i.test(question)) {
      if (files.length === 0 && folders.length === 0) {
        reply = "Your Drive is currently empty. Upload files or folders using the + New button or drag and drop.";
      } else {
        const lines = [
          ...folders.slice(0, 4).map((d) => `- Folder: **${d.name}**`),
          ...files.slice(0, 6).map((f) => `- File: **${f.name}** (${formatBytes(f.size_bytes)})`),
        ];
        reply = `Workspace items (${folders.length} folders, ${files.length} files):\n${lines.join("\n")}`;
      }
    } else {
      reply = `I didn't find a file or folder matching "${question}" in your Drive. You can ask me to check your storage quota, list your share links, search by file name or type, or share f0undr Team support details.`;
    }
  }

  return NextResponse.json({ reply, source: "f0undr-ai-builtin" });
}
