"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bot, RotateCcw, Send, X } from "lucide-react";
import { TypingDots } from "./LoadingUI";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface FounderAiDrawerProps {
  open: boolean;
  onClose: () => void;
}

const SUGGESTED_PROMPTS = [
  "Storage usage",
  "List my files",
  "Active share links",
  "Contact f0undr Team",
];

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[var(--ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--ink)] text-xs font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function FormattedMessage({ content, isUser }: { content: string; isUser: boolean }) {
  if (isUser) {
    return <span className="whitespace-pre-wrap">{content}</span>;
  }

  const blocks = content.split(/```[\s\S]*?```/g);
  const codeMatches = content.match(/```[\s\S]*?```/g) ?? [];

  return (
    <div className="space-y-2">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").filter((l, idx, arr) => !(l === "" && (idx === 0 || idx === arr.length - 1)));
        return (
          <React.Fragment key={bIdx}>
            {lines.length > 0 && (
              <div className="space-y-1">
                {lines.map((line, lIdx) => {
                  const trimmed = line.trim();
                  if (trimmed.startsWith("- ")) {
                    return (
                      <div key={lIdx} className="flex items-start gap-2 pl-1">
                        <span className="text-[var(--accent)] mt-0.5" aria-hidden="true">
                          •
                        </span>
                        <span className="flex-1">{renderInlineFormatting(trimmed.slice(2))}</span>
                      </div>
                    );
                  }
                  if (!trimmed) return <div key={lIdx} className="h-1" />;
                  return <p key={lIdx}>{renderInlineFormatting(line)}</p>;
                })}
              </div>
            )}
            {codeMatches[bIdx] && (
              <pre className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-xs font-mono overflow-x-auto text-[var(--ink)]">
                {codeMatches[bIdx].replace(/^```\w*\n?/, "").replace(/\n?```$/, "")}
              </pre>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

const INITIAL_MESSAGE: ChatMessage = {
  role: "assistant",
  content:
    "Hi! I'm **f0undr AI**, your f0undr Drive assistant. Ask me about your files, storage quota, share links, or f0undr Team support.",
};

export function FounderAiDrawer({ open, onClose }: FounderAiDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, open]);

  if (!open) return null;

  async function sendText(rawText: string) {
    const text = rawText.trim();
    if (!text || sending) return;

    const nextHistory: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/founder-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history: nextHistory.slice(-8) }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.ok ? data.reply : data.error ?? "Unable to reach f0undr AI.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Network error while contacting f0undr AI." },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendText(input);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Talk with f0undr AI"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--surface)] border-l border-[var(--line)] h-full flex flex-col shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--ink)] truncate">f0undr AI</h2>
              <p className="text-xs text-[var(--ink-muted)] truncate">Drive assistant by f0undr Team</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMessages([INITIAL_MESSAGE])}
              title="Reset conversation"
              aria-label="Reset conversation"
              className="p-1.5 rounded-lg border border-[var(--line)] hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close f0undr AI"
              className="px-2.5 py-1.5 rounded-lg border border-[var(--line)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--bg)]">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`w-fit text-sm leading-relaxed ${
                m.role === "user"
                  ? "ml-auto max-w-[82%] rounded-2xl rounded-br-sm bg-[var(--accent)] text-white px-4 py-2.5 shadow-xs"
                  : "max-w-[90%] rounded-2xl rounded-bl-sm bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] px-4 py-3 shadow-xs"
              }`}
            >
              <FormattedMessage content={m.content} isUser={m.role === "user"} />
            </div>
          ))}
          {sending && (
            <div className="w-fit rounded-2xl rounded-bl-sm px-4 py-3 bg-[var(--surface)] border border-[var(--line)] shadow-xs">
              <TypingDots />
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="px-3 pt-2.5 pb-1 border-t border-[var(--line)] bg-[var(--surface)] flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => sendText(prompt)}
              className="px-2.5 py-1 rounded-full border border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--surface-muted)] text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="p-3 bg-[var(--surface)] flex gap-2">
          <label htmlFor="founder-ai-input" className="sr-only">
            Message f0undr AI
          </label>
          <input
            id="founder-ai-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask f0undr AI about your files or quota..."
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--bg)] focus:bg-[var(--surface)]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message to f0undr AI"
            className="px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium disabled:opacity-50 flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
