import React from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import { LegalFooter } from "@/components/LegalFooter";

export const metadata: Metadata = {
  alternates: { canonical: "/refund" },
  title: "Refund Policy — f0undr Drive by f0undr Team",
  description: "Transparent refund and cancellation terms for paid f0undr Team storage or custom deployments.",
};

export default function RefundPage() {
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
          <RefreshCw className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--accent)]">f0undr Team · Billing Transparency</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Refund &amp; Cancellation Policy</h1>

        <div className="mt-8 space-y-6 text-sm text-[var(--ink-muted)] leading-relaxed">
          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">1. Self-Hosted &amp; Free Workspaces</h2>
            <p>
              Standard self-hosted f0undr Drive usage carries no subscription fees or hidden charges.
            </p>
          </section>

          <section className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[var(--ink)] mb-2">2. Custom Deployments &amp; Paid Storage Plans</h2>
            <p>
              For custom f0undr Team deployments or paid storage upgrades ordered via{" "}
              <a href="https://order.f0undrteam.site/" target="_blank" rel="noopener noreferrer" className="text-[var(--accent)] underline">
                order.f0undrteam.site
              </a>
              , unstarted milestones and unused prepaid storage periods are eligible for full refund within 7 business days upon written request to{" "}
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
