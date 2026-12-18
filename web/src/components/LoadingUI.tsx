import React from "react";
import { HardDrive, Loader2 } from "lucide-react";

export function BrandedSplashLoader({
  title = "f0undr Drive",
  subtitle = "Preparing your workspace...",
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-6"
    >
      <div className="w-full max-w-xs bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-7 shadow-sm text-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--accent)] text-white flex items-center justify-center mx-auto shadow-xs">
          <HardDrive className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-base font-semibold tracking-tight text-[var(--ink)]">{title}</h1>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">{subtitle}</p>
        <div className="mt-5 h-1.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[var(--accent)] fd-progress-bar" />
        </div>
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
        <div className="h-3.5 w-16 rounded fd-skeleton mb-3" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3.5 flex items-center gap-3"
            >
              <div className="w-6 h-6 rounded-md fd-skeleton shrink-0" />
              <div className="h-4 flex-1 rounded fd-skeleton" />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="h-3.5 w-14 rounded fd-skeleton mb-3" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3.5 space-y-3"
            >
              <div className="h-24 rounded-lg fd-skeleton" />
              <div className="h-4 w-3/4 rounded fd-skeleton" />
              <div className="flex justify-between">
                <div className="h-3 w-12 rounded fd-skeleton" />
                <div className="h-3 w-14 rounded fd-skeleton" />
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
  return <Loader2 className={`${className} animate-spin`} aria-hidden="true" />;
}
