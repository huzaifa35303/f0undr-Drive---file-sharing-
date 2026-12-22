"use client";

import { StoragePlan } from "@/components/StoragePlan";
import React, { useEffect, useState } from "react";
import { DriveUser, StorageUsage } from "@/lib/format";
import { AuthScreen } from "@/components/AuthScreen";
import { DriveWorkspace } from "@/components/DriveWorkspace";
import { BrandedSplashLoader, useSplashPhase } from "@/components/LoadingUI";

export default function DriveHome({ children }: { children: React.ReactNode }) {
  const initialListing = React.useRef<Promise<Response|null> | undefined>(undefined);
  const [checking, setChecking] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [user, setUser] = useState<DriveUser | null>(null);
  const [usage, setUsage] = useState<StorageUsage>({
    usedBytes: 0,
    quotaBytes: 5 * 1024 * 1024 * 1024,
    fileCount: 0,
  });

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/drive-sw.js").catch(()=>console.warn("Offline fallback unavailable"));
    }
    const controller = new AbortController();
    fetch("/api/auth", {signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]), cache: "no-store"})
      .then((r) => { if (!r.ok) throw Error("Unable to check session"); return r.json(); })
      .then((data) => {
        setHasUsers(Boolean(data.hasUsers));
        if (data.user) {
          if (data.user.storageChosen) initialListing.current = fetch("/api/items?section=my-drive",{cache:"no-store",signal:AbortSignal.timeout(15000)}).catch(()=>null);
          setUser(data.user);
          if (data.usage) setUsage(data.usage);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setSessionError(true); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, []);

  async function handleLogout() {
    await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    initialListing.current=undefined;
    setUser(null);
    setHasUsers(true);
  }

  const splash = useSplashPhase(checking);
  if (splash !== "done") {
    return <><BrandedSplashLoader closing={splash === "closing"} subtitle="Preparing your workspace..." />{children}</>;
  }

  if (sessionError) return <div role="alert" className="min-h-screen grid place-content-center text-center gap-4"><p>Could not check your session.</p><button className="text-[var(--accent)]" onClick={()=>window.location.reload()}>Try again</button></div>;

  if (!user) {
    return (
      <><AuthScreen
        hasUsers={hasUsers}
        onAuthenticated={(u, s, listing) => {
          initialListing.current=listing;
          setUser(u);
          setHasUsers(true);
          if (s) setUsage(s);
        }}
      />{children}</>
    );
  }

  if (!user.storageChosen) return (
    <main className="grid min-h-dvh place-items-center bg-[var(--bg)] p-5">
      <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 shadow-sm space-y-5">
        <p className="text-sm text-[var(--accent)] break-words">f0undr Drive · {user.email}</p>
        <StoragePlan initial={usage} onUsage={next=>{
          initialListing.current=undefined;
          setUsage(next);
          setUser({...user,storageChosen:true,storageQuotaBytes:next.quotaBytes});
        }}/>
        <button className="text-sm underline" onClick={handleLogout}>Sign out</button>
      </div>
    </main>
  );

  return (
    <DriveWorkspace
      user={user}
      initialUsage={usage}
      initialListing={initialListing.current}
      onLogout={handleLogout}
      onUserDeleted={() => {
        initialListing.current=undefined;
        setUser(null);
      }}
    />
  );
}
