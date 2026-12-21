import React from "react";
import Link from "next/link";
import { ArrowLeft, Cookie } from "lucide-react";
import type { Metadata } from "next";
import { LegalFooter } from "@/components/LegalFooter";

export const metadata: Metadata = {
  alternates: { canonical: "/cookie-policy" },
  title: "Cookie Policy — f0undr Drive by f0undr Team",
  description: "Essential cookies and local storage used by f0undr Drive.",
};

export default function CookiePolicyPage() {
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
          <Cookie className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--accent)]">f0undr Team · Cookie Transparency</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Cookie Policy</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          We only use strictly necessary first-party storage. We do not use advertising or third-party tracking cookies.
        </p>

        <div className="mt-8 bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--bg)] border-b border-[var(--line)] text-xs text-[var(--ink-muted)]">
              <tr>
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs">
              <tr>
                <td className="py-3 px-4 font-mono font-semibold text-[var(--ink)]">fd_session</td>
                <td className="py-3 px-4">HttpOnly Cookie (14 days)</td>
                <td className="py-3 px-4 text-[var(--ink-muted)]">Keeps your authenticated Drive session secure.</td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-mono font-semibold text-[var(--ink)]">f0undr_drive_cookie_consent</td>
                <td className="py-3 px-4">Essential LocalStorage</td>
                <td className="py-3 px-4 text-[var(--ink-muted)]">Remembers your cookie notice preference.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </main>
      <LegalFooter />
    </div>
  );
}
