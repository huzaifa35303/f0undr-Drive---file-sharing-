import React from "react";
import Link from "next/link";
import { ArrowLeft, Scale } from "lucide-react";
import type { Metadata } from "next";
import { LegalFooter } from "@/components/LegalFooter";

export const metadata: Metadata = {
  alternates: { canonical: "/terms" },
  title: "Terms of Service — f0undr Drive by f0undr Team",
  description: "Ownership, limited license to store and display images/files, transparent quotas, and acceptable use.",
};

export default function TermsPage() {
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
          <Scale className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--accent)]">f0undr Team · Terms</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Terms of Service</h1>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">
          Transparent terms with zero hidden fees · Operated by f0undr Team (f0undr)
        </p>

        <div className="mt-8 space-y-6 text-sm text-[var(--ink-muted)] leading-relaxed">
          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">1. Your Ownership &amp; License to Store Images and Files</h2>
            <p>
              You retain 100% ownership and intellectual property rights over every file, image, document, folder, and archive you upload. To operate f0undr Drive, you grant f0undr Team a limited, non-exclusive, revocable license strictly to store, back up, generate previews/thumbnails for, and transmit your uploaded images and files to you and the recipients you explicitly authorize.
            </p>
          </section>

          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">2. Storage Quotas &amp; Zero Hidden Fees</h2>
            <p>
              Every user quota is visibly displayed in your sidebar and configurable by your workspace administrator. Actual physical capacity depends on the configured server disk or connected cloud object storage bucket. There are no hidden fees, surprise auto-upgrades, or dark-pattern charges.
            </p>
          </section>

          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">3. Business Details &amp; Contact</h2>
            <p>
              Service Provider: <strong>f0undr Team (f0undr)</strong> · Website:{" "}
              <a href="https://f0undrteam.site" target="_blank" rel="noopener noreferrer" className="text-[var(--accent)] underline">
                https://f0undrteam.site
              </a>{" "}
              · Email: <a href="mailto:huzaifa.f0undr@gmail.com" className="text-[var(--accent)] underline">huzaifa.f0undr@gmail.com</a> · WhatsApp/Phone: +92 344 6789261 · Discord: king_huzaifa001.
            </p>
          </section>
        </div>
      </main>
      <LegalFooter />
    </div>
  );
}
