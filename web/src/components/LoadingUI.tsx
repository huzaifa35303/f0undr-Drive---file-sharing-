import { Folder, FileText } from "lucide-react";
import { DriveProgress } from "./DriveLoaders";
import React from "react";


export function useSplashPhase(pending: boolean) {
  const [introDone, setIntroDone] = React.useState(false);
  const [done, setDone] = React.useState(false);
  React.useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const skip = () => { if (motion.matches) setDone(true); };
    skip();
    motion.addEventListener("change", skip);
    const entrance = document.querySelector(".fd-brand-mark")?.getAnimations?.()[0];
    const elapsed = Number(entrance?.currentTime ?? 0);
    const remaining = entrance ? Math.max(0, 340 - elapsed) : 0;
    const timer = window.setTimeout(() => setIntroDone(true), remaining);
    return () => {
      motion.removeEventListener("change", skip);
      window.clearTimeout(timer);
    };
  }, []);
  const closing = introDone && !pending;
  React.useEffect(() => {
    if (!closing || done) return;
    const timer = window.setTimeout(() => setDone(true), 90);
    return () => window.clearTimeout(timer);
  }, [closing, done]);
  return pending ? "waiting" : done ? "done" : closing ? "closing" : "waiting";
}

export function BrandedSplashLoader({
  closing = false,
  title = "f0undr Drive",
  subtitle = "Opening Drive…",
}: {
  closing?: boolean;
  title?: string;
  subtitle?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-6"
    >
      <div className="fd-intro" data-closing={closing}>
        <div className="fd-brand-tile">
          <span aria-hidden="true" className="fd-halo"/>
          <svg aria-hidden="true" className="fd-brand-mark" width="76" height="76" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="fd-bg" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stopColor="#0F52BA"/>
      <stop offset="100%" stopColor="#0A2E6E"/>
    </linearGradient>
    <linearGradient id="fd-fold" x1="30" y1="16" x2="50" y2="44" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stopColor="#FFFFFF"/>
      <stop offset="100%" stopColor="#DCE8FC"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#fd-bg)"/>
  <path d="M15 22Q15 17 20 17H28L34 21H44Q49 21 49 26V42H15Z" fill="#A6C9FF"/>
  <g className="fd-paper">
    <rect x="19" y="21" width="24" height="18" rx="2" fill="#B7DBFF"/>
  </g>
  <g className="fd-paper fd-paper-last">
    <rect x="21" y="21" width="23" height="18" rx="2" fill="white" stroke="#B7D6FF"/>
    <path d="M25 25H39M25 29H34" stroke="#629CEB" strokeWidth="1.5" strokeLinecap="round"/>
  </g>
  <path className="fd-brand-folder" d="M15 21.5C15 19.0147 17.0147 17 19.5 17H27.8C29.07 17 30.28 17.53 31.14 18.47L33.5 21H44.5C46.9853 21 49 23.0147 49 25.5V42.5C49 44.9853 46.9853 47 44.5 47H19.5C17.0147 47 15 44.9853 15 42.5V21.5Z" fill="url(#fd-fold)"/>
  <g className="fd-brand-arrow"><path d="M26 35.5L32 29.5L38 35.5" stroke="#0F52BA" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
  <path d="M32 30.5V41" stroke="#0F52BA" strokeWidth="3.2" strokeLinecap="round"/>
</g></svg>

        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-[var(--ink)]">{title}</h1>
        <div className="mt-4"><DriveProgress/></div>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">{subtitle}</p>
      </div>
    </div>
  );
}

export function DriveWorkspaceSkeleton({ viewMode }: { viewMode: "grid" | "list" }) {
  if (viewMode === "list") {
    return (
      <div
        role="status"
        aria-label="Loading files and folders"
        className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line)] overflow-hidden"
      >
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-5 h-5 rounded fd-skeleton shrink-0" />
              <div className="h-4 w-48 max-w-full rounded fd-skeleton" />
            </div>
            <div className="h-3.5 w-16 rounded fd-skeleton hidden sm:block" />
            <div className="h-3.5 w-20 rounded fd-skeleton hidden md:block" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div role="status" aria-label="Loading files and folders" className="space-y-6">
      <div>
        <div className="mb-2.5 text-xs font-medium text-[var(--ink-muted)]">Folders</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              style={{ "--placeholder-delay": i * 110 + "ms" } as React.CSSProperties}
              className="fd-placeholder-card bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3.5 flex items-center gap-3"
            >
              <Folder aria-hidden="true" size={20} className="fd-placeholder-icon shrink-0"/>
              <div style={{width:["46%","62%","52%","38%"][i]}} className="h-2.5 rounded-full fd-skeleton" />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2.5 text-xs font-medium text-[var(--ink-muted)]">Files</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              style={{ "--placeholder-delay": i * 110 + "ms" } as React.CSSProperties}
              className="fd-placeholder-card bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3.5 space-y-3"
            >
              <div className="h-24 rounded-lg bg-[var(--bg)] grid place-items-center"><FileText aria-hidden="true" size={28} strokeWidth={1.4} className="fd-placeholder-icon"/></div>
              <div style={{width:["66%","48%","72%","56%"][i]}} className="h-3 rounded-full fd-skeleton" />
              <div className="flex justify-between">
                <div className="h-2 w-12 rounded fd-skeleton" />
                <div className="h-2 w-14 rounded fd-skeleton" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading items" className="space-y-2.5 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-3"
        >
          <div className="space-y-2 flex-1">
            <div className="h-3.5 w-2/3 rounded fd-skeleton" />
            <div className="h-3 w-1/3 rounded fd-skeleton" />
          </div>
          <div className="h-7 w-16 rounded-lg fd-skeleton shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function TextPreviewSkeleton() {
  return (
    <div role="status" aria-label="Loading file preview" className="space-y-3">
      <div className="h-4 w-1/3 rounded fd-skeleton" />
      <div className="h-3.5 w-full rounded fd-skeleton" />
      <div className="h-3.5 w-11/12 rounded fd-skeleton" />
      <div className="h-3.5 w-4/5 rounded fd-skeleton" />
      <div className="h-3.5 w-9/12 rounded fd-skeleton" />
    </div>
  );
}

export function TypingDots() {
  return (
    <span role="status" aria-label="f0undr AI is typing" className="inline-flex items-center gap-1.5 py-0.5">
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] fd-typing-dot" />
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] fd-typing-dot" />
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] fd-typing-dot" />
    </span>
  );
}

export function InlineSpinner({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className + " fd-orbit"} fill="none" stroke="currentColor" strokeWidth="4" aria-hidden="true">
      <circle cx="24" cy="24" r="20" opacity=".18" />
      <circle cx="24" cy="24" r="20" strokeLinecap="round" strokeDasharray="64 126" />
    </svg>
  );
}

export function AuthMark({ state }: { state: "checking" | "success" | "failed" }) {
  if (state === "checking") {
    return (
      <span className="relative grid place-items-center" aria-hidden="true">
        <InlineSpinner className="w-16 h-16 text-[var(--accent)]" />
        <img src="/icon.svg" alt="" width="32" height="32" className="absolute" />
      </span>
    );
  }
  const ok = state === "success";
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="4"
      strokeLinecap="round" strokeLinejoin="round"
      className={ok ? "fd-seal w-16 h-16 text-[var(--success)]" : "fd-seal fd-reject w-10 h-10 shrink-0"}>
      <circle cx="32" cy="32" r="30" fill="currentColor" fillOpacity=".09" stroke="none"/>
      <circle className="fd-trace" pathLength="1" cx="32" cy="32" r="25" transform="rotate(-90 32 32)" />
      <path className="fd-trace fd-symbol" pathLength="1" d={ok ? "M20 32l8 8 16-17" : "M24 24l16 16M40 24L24 40"} />
    </svg>
  );
}
