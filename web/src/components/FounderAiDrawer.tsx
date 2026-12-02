"use client";

import React, { useEffect, useState } from "react";
import { Bot, Send, X } from "lucide-react";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface FounderAiDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function FounderAiDrawer({ open, onClose }: FounderAiDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Hello! I'm f0undr AI. Ask me about your files, storage quota, share links, or f0undr Team support.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Talk with f0undr AI"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[var(--surface)] border-l border-[var(--line)] h-full flex flex-col shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Bot className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink)]">f0undr AI</h2>
              <p className="text-xs text-[var(--ink-muted)]">Drive assistant by f0undr Team</p>
            </div>
          </div>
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

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--bg)]">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                m.role === "user"
                  ? "ml-auto bg-[var(--accent)] text-white"
                  : "bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)]"
              }`}
            >
              {m.content}
            </div>
          ))}
          {sending && (
            <div className="max-w-[75%] rounded-xl px-3.5 py-2.5 text-xs bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-muted)]">
              Thinking...
            </div>
          )}
        </div>

        <form onSubmit={handleSend} className="p-3 border-t border-[var(--line)] bg-[var(--surface)] flex gap-2">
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
