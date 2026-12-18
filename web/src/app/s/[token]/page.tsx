"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, Eye, File as FileIcon, Folder, HardDrive, Lock } from "lucide-react";
import { DriveFile, DriveFolder, formatBytes, formatRelativeDate } from "@/lib/format";
import { FilePreviewModal } from "@/components/FilePreviewModal";
import { SkeletonRows } from "@/components/LoadingUI";

interface PublicShareState {
  locked: boolean; downloadsOnly?: boolean;
  resourceType?: "file" | "folder";
  permission?: string;
  ownerName?: string;
  expiresAt?: string | null;
  file?: DriveFile;
  rootFolder?: { id: string; name: string };
  activeFolderId?: string;
  folders?: DriveFolder[];
  files?: DriveFile[];
}

export default function PublicSharePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [data, setData] = useState<PublicShareState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordInput, setPasswordInput] = useState("");
  const [unlockedPassword, setUnlockedPassword] = useState("");
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<DriveFile | null>(null);

  const loadShare = useCallback(
    async (pwd?: string, folderId?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
        const headers: Record<string, string> = {};
        if (pwd) headers["x-share-password"] = pwd;
        const res = await fetch(`/api/public/${token}${query}`, { headers });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error ?? "Unable to load shared item.");
          return;
        }
        setData(json);
      } catch {
        setError("Network error while loading shared resource.");
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadShare(unlockedPassword || undefined, activeFolderId);
  }, [loadShare, unlockedPassword, activeFolderId]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/public/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: passwordInput }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Incorrect password.");
      return;
    }
    setUnlockedPassword(passwordInput);
    setData(json);
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      <header className="h-16 bg-[var(--surface)] border-b border-[var(--line)] px-4 sm:px-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 font-semibold text-base">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center">
            <HardDrive className="w-4 h-4" />
          </div>
          <span>f0undr Drive</span>
        </Link>
        <Link
          href="/"
          className="px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium"
        >
          Open my Drive
        </Link>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-6 sm:p-10">
        {loading ? (
          <SkeletonRows rows={4} />
        ) : error && !data?.locked ? (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center max-w-md mx-auto">
            <h1 className="text-lg font-semibold text-[var(--ink)]">Share unavailable</h1>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">{error}</p>
          </div>
        ) : data?.locked ? (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 max-w-md mx-auto shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-4">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold">Password required</h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Enter the password provided by the owner to access this shared {data.resourceType}.
            </p>
            <form onSubmit={handleUnlock} className="mt-5 space-y-3">
              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Share password"
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[var(--line)]"
              />
              {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium"
              >
                Unlock link
              </button>
            </form>
          </div>
        ) : data?.resourceType === "file" && data.file ? (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 sm:p-8 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--line)]">
              <div>
                <h1 className="text-xl font-semibold break-all">{data.file.name}</h1>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  Shared by {data.ownerName} · {formatBytes(data.file.size_bytes)} · {data.file.mime_type}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  disabled={data.downloadsOnly}
                  type="button"
                  onClick={() => setPreviewFile(data.file ?? null)}
                  className="px-4 py-2 rounded-lg border border-[var(--line)] hover:bg-[var(--surface-muted)] text-sm font-medium flex items-center gap-2"
                >
                  <Eye className="w-4 h-4" /> Preview
                </button>
                <a
                  href={`/api/files/${data.file.id}/content?shareToken=${encodeURIComponent(token)}&download=1${
                    unlockedPassword ? `&sharePassword=${encodeURIComponent(unlockedPassword)}` : ""
                  }`}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium flex items-center gap-2"
                >
                  <Download className="w-4 h-4" /> Download
                </a>
              </div>
            </div>

            {!data.downloadsOnly && data.file.mime_type.startsWith("image/") && (
              <div className="mt-6 flex justify-center">
                <img
                  src={`/api/files/${data.file.id}/content?shareToken=${encodeURIComponent(token)}${
                    unlockedPassword ? `&sharePassword=${encodeURIComponent(unlockedPassword)}` : ""
                  }`}
                  alt={data.file.name}
                  className="max-h-[65vh] rounded-xl border border-[var(--line)] object-contain"
                />
              </div>
            )}
          </div>
        ) : data?.resourceType === "folder" && data.rootFolder ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold">{data.rootFolder.name}</h1>
                <p className="text-sm text-[var(--ink-muted)]">Shared folder by {data.ownerName}</p>
              </div>
              {activeFolderId && activeFolderId !== data.rootFolder.id && (
                <button
                  type="button"
                  onClick={() => setActiveFolderId(data.rootFolder?.id ?? null)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to root
                </button>
              )}
            </div>

            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line)]">
              {(data.folders ?? []).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFolderId(f.id)}
                  className="w-full px-4 py-3 flex items-center justify-between hover:bg-[var(--bg)] text-left"
                >
                  <span className="flex items-center gap-3 font-medium text-sm">
                    <Folder className="w-4 h-4 text-[var(--accent)] fill-[var(--accent-soft)]" />
                    {f.name}
                  </span>
                  <span className="text-xs text-[var(--ink-muted)]">{formatRelativeDate(f.updated_at)}</span>
                </button>
              ))}

              {(data.files ?? []).map((file) => (
                <div key={file.id} className="px-4 py-3 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    disabled={data.downloadsOnly} onClick={() => setPreviewFile(file)}
                    className="flex items-center gap-3 min-w-0 text-left hover:text-[var(--accent)]"
                  >
                    <FileIcon className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                    <span className="text-sm font-medium truncate">{file.name}</span>
                  </button>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-[var(--ink-muted)]">{formatBytes(file.size_bytes)}</span>
                    <a
                      href={`/api/files/${file.id}/content?shareToken=${encodeURIComponent(token)}&download=1${
                        unlockedPassword ? `&sharePassword=${encodeURIComponent(unlockedPassword)}` : ""
                      }`}
                      className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                      title="Download"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              ))}

              {(data.folders?.length ?? 0) === 0 && (data.files?.length ?? 0) === 0 && (
                <div className="p-8 text-center text-sm text-[var(--ink-muted)]">This shared folder is empty.</div>
              )}
            </div>
          </div>
        ) : null}
      </main>

      <FilePreviewModal
        file={previewFile}
        shareToken={token}
        sharePassword={unlockedPassword || undefined}
        onClose={() => setPreviewFile(null)}
      />
    </div>
  );
}
