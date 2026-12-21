import React from "react";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import type { Metadata } from "next";
import { LegalFooter } from "@/components/LegalFooter";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy Policy — f0undr Drive by f0undr Team",
  description: "Data minimization, zero third-party ad SDKs, age consent, and account deletion rights.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-12">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent)] hover:underline mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to f0undr Drive</span>
        </Link>

        <div className="flex items-center gap-2.5 mb-2">
          <Shield className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--accent)]">f0undr Team · Privacy Standards</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Effective 2026 · Operated by f0undr Team (f0undr)
        </p>

        <div className="mt-8 space-y-6 text-sm text-[var(--ink-muted)] leading-relaxed">
          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">1. Data Minimization (Only Needed Data)</h2>
            <p>
              We collect only the minimum information required to operate your file storage workspace: your name, email address, hashed password, consent timestamps, uploaded files, folder metadata, and sharing permissions. We never sell or rent your data.
            </p>
          </section>

          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">2. Third-Party SDK Audit</h2>
            <p>
              f0undr Drive has been audited to exclude third-party advertising pixels, behavioral analytics SDKs, and cross-site trackers. Authentication uses first-party `HttpOnly` session cookies (`fd_session`).
            </p>
          </section>

          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">3. Children&apos;s Privacy &amp; Age Consent</h2>
            <p>
              Account registration requires confirming that you are at least 13 years old (or the minimum digital consent age in your jurisdiction) or have verifiable parental or guardian consent.
            </p>
          </section>

          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">4. Data Deletion &amp; Unsubscribe Rights</h2>
            <p>
              You may delete your operational logs inside the <strong>Logs</strong> tab, unsubscribe from optional communications at{" "}
              <Link href="/unsubscribe" className="text-[var(--accent)] underline">
                /unsubscribe
              </Link>
              , or permanently delete your entire account and stored files from <strong>Account &amp; Privacy</strong> in the workspace sidebar—or email{" "}
              <a href="mailto:huzaifa.f0undr@gmail.com" className="text-[var(--accent)] underline">
                huzaifa.f0undr@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>
      <LegalFooter />
    </div>
  );
}
