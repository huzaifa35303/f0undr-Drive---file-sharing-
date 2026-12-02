"use client";

import React, { useEffect, useState } from "react";
import { DriveUser, StorageUsage } from "@/lib/format";
import { AuthScreen } from "@/components/AuthScreen";
import { DriveWorkspace } from "@/components/DriveWorkspace";

export default function HomePage() {
  const [checking, setChecking] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [user, setUser] = useState<DriveUser | null>(null);
  const [usage, setUsage] = useState<StorageUsage>({
    usedBytes: 0,
    quotaBytes: 5 * 1024 * 1024 * 1024,
    fileCount: 0,
  });

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((data) => {
        setHasUsers(Boolean(data.hasUsers));
        if (data.user) {
          setUser(data.user);
          if (data.usage) setUsage(data.usage);
        }
      })
      .finally(() => setChecking(false));
  }, []);

  async function handleLogout() {
    await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setUser(null);
    setHasUsers(true);
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] text-sm text-[var(--ink-muted)]">
        Loading f0undr Drive...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        hasUsers={hasUsers}
        onAuthenticated={(u, s) => {
          setUser(u);
          setHasUsers(true);
          if (s) setUsage(s);
        }}
      />
    );
  }

  return (
    <DriveWorkspace
      user={user}
      initialUsage={usage}
      onLogout={handleLogout}
      onUserDeleted={() => {
        setUser(null);
      }}
    />
  );
}
