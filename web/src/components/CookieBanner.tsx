"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";

const CONSENT_KEY = "f0undr_drive_cookie_consent";

export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_KEY);
      if (!saved) setVisible(true);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  function saveChoice(choice: "essential" | "acknowledged") {
    try {
      window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, savedAt: new Date().toISOString() }));
    } catch {
      // Ignore storage errors
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <aside
      aria-label="Cookie consent notice"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-50 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0 mt-0.5">
          <Cookie className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="text-xs text-[var(--ink-muted)] leading-relaxed">
          <p className="font-semibold text-[var(--ink)] text-sm mb-1">Essential cookies only</p>
          <p>
            f0undr Drive uses strictly necessary session cookies and zero third-party ad trackers. Read our{" "}
            <Link href="/cookie-policy" className="text-[var(--accent)] underline">
              Cookie Policy
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="text-[var(--accent)] underline">
              Privacy Policy
            </Link>
            .
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveChoice("essential")}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium"
            >
              Accept essential cookies
            </button>
            <button
              type="button"
              onClick={() => saveChoice("acknowledged")}
              className="px-3.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] font-medium"
            >
              Reject non-essential
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
