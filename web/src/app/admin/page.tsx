"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { DriveUser } from "@/lib/format";
import { AdminDashboard } from "@/components/AdminDashboard";

export default function AdminPage() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<DriveUser | null>(null);

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => setUser(d.user ?? null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
        Checking admin permissions...
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] p-6">
        <div className="max-w-md w-full bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-[var(--ink)]">Admin access required</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Sign in with an administrator account (such as Demo Workspace) to access platform management.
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

  return <AdminDashboard currentUser={user} />;
}
