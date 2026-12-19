"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { DriveUser } from "@/lib/format";
import { AdminDashboard } from "@/components/AdminDashboard";
import { BrandedSplashLoader, useSplashPhase } from "@/components/LoadingUI";

export default function AdminPage() {
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [user, setUser] = useState<DriveUser | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth", {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]), cache: "no-store"})
      .then((r) => { if (!r.ok) throw Error("Unable to check session"); return r.json(); })
      .then((d) => setUser(d.user ?? null))
      .catch(() => { if (!controller.signal.aborted) setSessionError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const splash = useSplashPhase(loading);
  if (splash !== "done") {
    return <BrandedSplashLoader closing={splash === "closing"} title="f0undr Drive Admin" subtitle="Verifying administrator access..." />;
  }

  if (sessionError) return <div role="alert" className="min-h-screen grid place-content-center text-center gap-4"><p>Could not check your session.</p><button className="text-[var(--accent)]" onClick={()=>window.location.reload()}>Try again</button></div>;

  if (!user || user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] p-6">
        <div className="max-w-md w-full bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-[var(--ink)]">Admin access required</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Sign in with an administrator account to access platform management.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex px-4 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium"
          >
            Return to Drive
          </Link>
        </div>
      </div>
    );
  }

  if (!user.storageChosen) return <main className="min-h-dvh grid place-items-center"><Link className="underline" href="/">Choose your Drive storage to continue</Link></main>;
  return <AdminDashboard currentUser={user} />;
}
