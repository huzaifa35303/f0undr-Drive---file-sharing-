"use client";

import React, { useState } from "react";
import { HardDrive, Lock, Mail, User, ArrowRight } from "lucide-react";
import { DriveUser, StorageUsage } from "@/lib/format";

interface AuthScreenProps {
  onAuthenticated: (user: DriveUser, usage: StorageUsage) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitAuth(payload: {
    action: "login" | "register";
    email: string;
    password: string;
    name?: string;
  }) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Authentication failed.");
        return;
      }
      onAuthenticated(data.user, data.usage);
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitAuth({ action: mode, email, password, name });
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col lg:flex-row">
      <div className="lg:w-1/2 bg-[var(--surface)] border-b lg:border-b-0 lg:border-r border-[var(--line)] p-8 lg:p-16 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center">
            <HardDrive className="w-5 h-5" />
          </div>
          <span className="text-xl font-semibold tracking-tight text-[var(--ink)]">f0undr Drive</span>
        </div>

        <div className="my-12 max-w-md">
          <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-[var(--ink)] leading-tight">
            Store, organize, and share files with full control.
          </h1>
          <p className="mt-4 text-base text-[var(--ink-muted)] leading-relaxed">
            Upload documents, stream media previews, manage folder hierarchies, and generate password-protected or expiring share links from desktop or mobile.
          </p>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
              <div className="font-medium text-[var(--ink)]">Direct &amp; Public Sharing</div>
              <p className="mt-1 text-[var(--ink-muted)]">
                Share with team accounts or create expiring, password-locked links.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)]">
              <div className="font-medium text-[var(--ink)]">Web + Mobile Sync</div>
              <p className="mt-1 text-[var(--ink-muted)]">
                Installable PWA and companion mobile API with bearer token auth.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-[var(--ink-muted)]">
          Demo accounts: demo@f0undr.drive and alex@f0undr.drive (password: demo1234)
        </p>
      </div>

      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex gap-2 p-1 rounded-lg bg-[var(--surface-muted)] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                mode === "login"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                mode === "register"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-sm font-medium text-[var(--ink)] mb-1.5">Full name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-[var(--ink)] mb-1.5">Email address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--ink)] mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
            >
              <span>{loading ? "Working..." : mode === "login" ? "Sign in" : "Create workspace"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-5 pt-5 border-t border-[var(--line)]">
            <button
              type="button"
              disabled={loading}
              onClick={() => submitAuth({ action: "login", email: "demo@f0undr.drive", password: "demo1234" })}
              className="w-full py-2.5 px-4 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-sm font-medium text-[var(--ink)] transition-colors"
            >
              Continue as Demo Workspace
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
