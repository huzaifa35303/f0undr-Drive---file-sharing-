import React from "react";
import Link from "next/link";

export function LegalFooter() {
  return (
    <footer className="border-t border-[var(--line)] bg-[var(--surface)] px-4 sm:px-8 py-5 text-xs text-[var(--ink-muted)]">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="font-semibold text-[var(--ink)]">f0undr Drive</span> (
          <a href="https://drive.f0undrteam.site" className="hover:underline">
            drive.f0undrteam.site
          </a>
          ) by{" "}
          <a
            href="https://f0undrteam.site"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--accent)] hover:underline"
          >
            f0undr Team (f0undr)
          </a>{" "}
          · Contact:{" "}
          <a href="mailto:huzaifa.f0undr@gmail.com" className="hover:underline">
            huzaifa.f0undr@gmail.com
          </a>{" "}
          · +92 344 6789261
        </div>
        <nav aria-label="Legal and compliance links" className="flex flex-wrap items-center gap-4">
          <Link href="/privacy" className="hover:text-[var(--ink)] hover:underline">
            Privacy Policy
          </Link>
          <Link href="/status" className="hover:underline">Status</Link>
          <Link href="/terms" className="hover:text-[var(--ink)] hover:underline">
            Terms of Service
          </Link>
          <Link href="/refund" className="hover:text-[var(--ink)] hover:underline">
            Refund Policy
          </Link>
          <Link href="/cookie-policy" className="hover:text-[var(--ink)] hover:underline">
            Cookie Policy
          </Link>
          <Link href="/unsubscribe" className="hover:text-[var(--ink)] hover:underline">
            Unsubscribe
          </Link>
        </nav>
      </div>
    </footer>
  );
}
