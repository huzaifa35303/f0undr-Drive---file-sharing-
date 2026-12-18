"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, MailX } from "lucide-react";
import { LegalFooter } from "@/components/LegalFooter";
import { SkeletonRows } from "@/components/LoadingUI";

export default function UnsubscribePage() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [optedIn, setOptedIn] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setSignedIn(true);
          setOptedIn(Boolean(d.user.marketingOptIn));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleUnsubscribe() {
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ marketingOptIn: false }),
    });
    if (res.ok) {
      setOptedIn(false);
      setDone(true);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      <main className="flex-1 max-w-xl w-full mx-auto px-6 py-16">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent)] hover:underline mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to f0undr Drive</span>
        </Link>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8">
          <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-4">
            <MailX className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold">Email &amp; Update Preferences</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">
            f0undr Drive never sends spam. If you opted in to product or security notices during registration, you can unsubscribe here with one click.
          </p>

          {loading ? (
            <div className="mt-6">
              <SkeletonRows rows={2} />
            </div>
          ) : !signedIn ? (
            <div className="mt-6 space-y-3">
              <p className="text-sm text-[var(--ink-muted)]">
                Sign in to manage your account preference, or email{" "}
                <a href="mailto:huzaifa.f0undr@gmail.com?subject=Unsubscribe" className="text-[var(--accent)] underline">
                  huzaifa.f0undr@gmail.com
                </a>
                .
              </p>
              <Link
                href="/"
                className="inline-flex px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium"
              >
                Sign in to f0undr Drive
              </Link>
            </div>
          ) : done || !optedIn ? (
            <div className="mt-6 p-4 rounded-xl bg-[var(--success-soft)] text-[var(--success)] text-sm flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>You are unsubscribed from all optional marketing and product update emails.</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleUnsubscribe}
              className="mt-6 px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium"
            >
              Unsubscribe from optional emails
            </button>
          )}
        </div>
      </main>
      <LegalFooter />
    </div>
  );
}
