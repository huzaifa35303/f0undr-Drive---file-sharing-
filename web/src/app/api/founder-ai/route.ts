import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getRequestUser } from "@/lib/auth";
import { getUserStorageUsage, logSystemEvent } from "@/lib/drive";
import { formatBytes } from "@/lib/format";

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as {
    message?: string;
    history?: Array<{ role: "user" | "assistant"; content: string }>;
  };

  const question = (body.message ?? "").trim();
  if (!question) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const db = getDb();
  const usage = getUserStorageUsage(user.id);
  const files = db
    .prepare(
      "SELECT id, name, mime_type, size_bytes, is_starred, updated_at FROM files WHERE owner_id = ? AND trashed_at IS NULL ORDER BY updated_at DESC LIMIT 100"
    )
    .all(user.id) as Array<{
    id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
    is_starred: number;
    updated_at: string;
  }>;

  const folders = db
    .prepare(
      "SELECT id, name, updated_at FROM folders WHERE owner_id = ? AND trashed_at IS NULL ORDER BY updated_at DESC LIMIT 100"
    )
    .all(user.id) as Array<{ id: string; name: string; updated_at: string }>;

  const shareLinks = db
    .prepare(
      `SELECT l.token, l.resource_type, l.permission, l.download_count, COALESCE(f.name, d.name, 'Item') as resource_name
       FROM share_links l
       LEFT JOIN files f ON l.resource_type = 'file' AND f.id = l.resource_id
       LEFT JOIN folders d ON l.resource_type = 'folder' AND d.id = l.resource_id
       WHERE l.owner_id = ?
       ORDER BY l.created_at DESC LIMIT 20`
    )
    .all(user.id) as Array<{
    token: string;
    resource_type: string;
    permission: string;
    download_count: number;
    resource_name: string;
  }>;

  logSystemEvent(user.id, "founder_ai_query", `Asked f0undr AI: "${question.slice(0, 80)}"`);

  // Optional bridge to standalone f0undr AI server if configured
  const externalAiUrl = process.env.FOUNDR_AI_URL;
  if (externalAiUrl) {
    try {
      const upstream = await fetch(`${externalAiUrl.replace(/\/$/, "")}/api/chat`, {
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
        const text = await upstream.text();
        if (text.trim()) {
          return NextResponse.json({ reply: text, source: "f0undr-ai-server" });
        }
      }
    } catch {
      // Fall back cleanly to built-in f0undr Drive assistant
    }
  }

  const qLower = question.toLowerCase();
  const matchedFiles = files.filter(
    (f) =>
      f.name.toLowerCase().includes(qLower) ||
      f.mime_type.toLowerCase().includes(qLower) ||
      qLower.split(/\s+/).some((tok) => tok.length > 2 && f.name.toLowerCase().includes(tok))
  );

  let reply = "";

  if (/\b(storage|quota|space|usage|gb|mb|size)\b/i.test(question)) {
    const pct = Math.round((usage.usedBytes / Math.max(usage.quotaBytes, 1)) * 100);
    reply = `You are using **${formatBytes(usage.usedBytes)}** of your **${formatBytes(usage.quotaBytes)}** quota (${pct}%) across **${usage.fileCount} files** and **${folders.length} folders**.`;
  } else if (/\b(share|shared|link|links|public)\b/i.test(question)) {
    if (shareLinks.length === 0) {
      reply = "You don't have any active public share links yet. Click the Share button on any file or folder to generate a link with optional password protection and expiry.";
    } else {
      const lines = shareLinks
        .slice(0, 5)
        .map((l) => `- **${l.resource_name}** (${l.resource_type}, ${l.permission}) — \`/s/${l.token}\` (${l.download_count} downloads)`);
      reply = `You have **${shareLinks.length}** active public share link(s):\n${lines.join("\n")}`;
    }
  } else if (/\b(founder|f0undr|team|contact|support|email|whatsapp|discord)\b/i.test(question)) {
    reply = [
      "**f0undr Drive** is built by **f0undr Team** (`https://f0undrteam.site`).",
      "- **Email:** `huzaifa.f0undr@gmail.com`",
      "- **WhatsApp / Phone:** `+92 344 6789261`",
      "- **Discord:** `king_huzaifa001`",
      "- **Order Portal:** `https://order.f0undrteam.site/`",
    ].join("\n");
  } else if (/\b(privacy|terms|refund|cookie|delete|legal|unsubscribe)\b/i.test(question)) {
    reply =
      "You can review our **Privacy Policy** (`/privacy`), **Terms of Service** (`/terms`), **Refund Policy** (`/refund`), and **Cookie Policy** (`/cookie-policy`) from the footer. To unsubscribe from optional updates or permanently delete your account and files, open **Account & Privacy** in the sidebar.";
  } else if (matchedFiles.length > 0) {
    const lines = matchedFiles
      .slice(0, 6)
      .map((f) => `- **${f.name}** (${formatBytes(f.size_bytes)}, ${f.mime_type})`);
    reply = `I found **${matchedFiles.length}** matching file(s) in your Drive:\n${lines.join("\n")}`;
  } else if (/\b(list|files|folders|all|what|recent|summary|overview)\b/i.test(question)) {
    const fileLines = files
      .slice(0, 5)
      .map((f) => `- **${f.name}** (${formatBytes(f.size_bytes)})`);
    reply =
      files.length === 0 && folders.length === 0
        ? "Your Drive workspace is currently empty. Use **+ New** or drag and drop files or folders to get started."
        : `You have **${folders.length} folder(s)** and **${files.length} file(s)** using **${formatBytes(usage.usedBytes)}**.\n${fileLines.join("\n")}`;
  } else {
    reply = `I'm **f0undr AI**, your f0undr Drive workspace assistant. Right now your workspace has **${files.length} file(s)** and **${folders.length} folder(s)** (${formatBytes(usage.usedBytes)} used).\n\nTry asking:\n- *"How much storage space am I using?"*\n- *"Show my active share links"*\n- *"Find my PDFs or spreadsheets"*\n- *"How do I contact f0undr Team?"*`;
  }

  return NextResponse.json({ reply, source: "f0undr-ai-builtin" });
}
