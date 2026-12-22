"use client";
import { ShareQR } from "./QuickActions";

import React, { useEffect, useState } from "react";
import { Check, Copy, Globe, Lock, Trash2, UserPlus, X } from "lucide-react";
import { SkeletonRows } from "./LoadingUI";

interface ShareTarget {
  expiry?: string;
  type: "file" | "folder";
  id: string;
  name: string;
}

interface LinkEntry {
  id: string;
  token: string;
  permission: "viewer" | "editor";
  has_password: number;
  expires_at: string | null;
  max_downloads: number | null; views: number; last_access: string | null; notify: number;
  download_count: number;
  created_at: string;
}

interface UserShareEntry {
  id: string;
  permission: "viewer" | "editor";
  user_id: string;
  email: string;
  name: string;
}

interface ShareModalProps {
  target: ShareTarget | null;
  onClose: () => void;
}

export function ShareModal({ target, onClose }: ShareModalProps) {
  const [links, setLinks] = useState<LinkEntry[]>([]);
  const [userShares, setUserShares] = useState<UserShareEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const [email, setEmail] = useState("");
  const [userPerm, setUserPerm] = useState<"viewer" | "editor">("viewer");
  const [linkPerm, setLinkPerm] = useState<"viewer" | "editor">("viewer");
  const [linkPassword, setLinkPassword] = useState("");
  const [limit,setLimit] = useState('');
  const [notify,setNotify] = useState(false);
  const [expiryHours, setExpiryHours] = useState<string>("never");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(()=>{setExpiryHours((target as (ShareTarget & {expiry?:string}) | null)?.expiry ?? "never");},[target]);

  const pending = React.useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  async function loadShares(t: ShareTarget) {
    pending.current?.abort();
    const controller=pending.current=new AbortController();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/shares?resourceType=${t.type}&resourceId=${t.id}`,{signal:controller.signal});
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load shares.");
        return;
      }
      setLinks(data.links ?? []);
      setUserShares(data.userShares ?? []);
    } catch {
      if(!controller.signal.aborted)setError("Network error while loading share settings.");
    } finally {
      if(!controller.signal.aborted)setLoading(false);
    }
  }

  useEffect(() => {
    if (!target) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, onClose]);

  useEffect(() => {
    if (target) {
      setStatusMsg(null);
      setError(null);
      loadShares(target);
    }
  }, [target]);

  if (!target) return null;

  async function handleShareWithUser(e: React.FormEvent) {
    e.preventDefault();
    if (!target || !email.trim()) return;
    setError(null);
    setStatusMsg(null);
    const res = await fetch("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "user",
        resourceType: target.type,
        resourceId: target.id,
        email: email.trim(),
        permission: userPerm,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not share with user.");
      return;
    }
    setEmail("");
    setStatusMsg(`Shared with ${data.sharedWith.email}.`);
    loadShares(target);
  }

  async function handleCreateLink(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);
    setStatusMsg(null);
    const expiresInHours = expiryHours === "never" ? null : Number(expiryHours);
    const res = await fetch("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "link",
        resourceType: target.type,
        resourceId: target.id,
        permission: linkPerm,
        password: linkPassword.trim() || undefined,
        expiresInHours, maxDownloads: limit ? Number(limit) : null, notify,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not create share link.");
      return;
    }
    setLinkPassword("");
    setLimit("");setNotify(false);
    setStatusMsg("Public share link created.");
    loadShares(target);
  }

  async function handleRevokeLink(linkId: string) {
    if (!target) return;
    await fetch(`/api/shares?linkId=${linkId}`, { method: "DELETE" });
    loadShares(target);
  }

  async function handleRevokeUser(itemShareId: string) {
    if (!target) return;
    await fetch(`/api/shares?itemShareId=${itemShareId}`, { method: "DELETE" });
    loadShares(target);
  }

  function copyLink(token: string, id: string) {
    const url = `${window.location.origin}/s/${token}`;
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${target.name}`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[var(--line)] flex items-center justify-between">
          <div className="min-w-0 pr-4">
            <h2 className="text-base font-semibold text-[var(--ink)] truncate">Share &ldquo;{target.name}&rdquo;</h2>
            <p className="text-xs text-[var(--ink-muted)] capitalize">{target.type} permissions and links</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-2 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {error && <div className="p-3 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-sm">{error}</div>}
          {statusMsg && (
            <div className="p-3 rounded-lg bg-[var(--success-soft)] text-[var(--success)] text-sm">{statusMsg}</div>
          )}

          <section>
            <h3 className="text-sm font-semibold text-[var(--ink)] mb-2 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[var(--accent)]" />
              <span>Share with people</span>
            </h3>
            <form onSubmit={handleShareWithUser} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@domain.com"
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              />
              <select
                value={userPerm}
                onChange={(e) => setUserPerm(e.target.value as "viewer" | "editor")}
                className="px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition-colors"
              >
                Invite
              </button>
            </form>

            {userShares.length > 0 && (
              <div className="mt-3 divide-y divide-[var(--line)] border border-[var(--line)] rounded-lg">
                {userShares.map((s) => (
                  <div key={s.id} className="px-3 py-2.5 flex items-center justify-between text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--ink)] truncate">{s.name}</div>
                      <div className="text-xs text-[var(--ink-muted)] truncate">{s.email}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--ink-muted)] capitalize">
                        {s.permission}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRevokeUser(s.id)}
                        aria-label={`Remove ${s.email}`}
                        className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="pt-5 border-t border-[var(--line)]">
            <h3 className="text-sm font-semibold text-[var(--ink)] mb-2 flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--accent)]" />
              <span>Public share links</span>
            </h3>
            <form onSubmit={handleCreateLink} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input aria-label="Download limit" type="number" min="1" max="1000000" placeholder="Download limit (optional)" value={limit} onChange={e=>setLimit(e.target.value)} className="min-w-0 border border-[var(--line)] rounded-lg p-2 text-sm"/>
              <label className="text-xs self-center"><input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)}/> Notify owner in Activity on access</label>
              {limit && <small>Limited links allow downloads only. Each file request counts.</small>}
              <select
                value={linkPerm}
                onChange={(e) => setLinkPerm(e.target.value as "viewer" | "editor")}
                className="px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              >
                <option value="viewer">Anyone can view</option>
                <option value="editor">Anyone can edit</option>
              </select>
              <select
                value={expiryHours}
                onChange={(e) => setExpiryHours(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              >
                <option value="never">Never expires</option>
                <option value="24">Expires in 24h</option>
                <option value="168">Expires in 7 days</option>
                <option value="720">Expires in 30 days</option>
              </select>
              <input
                type="password"
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                placeholder="Optional password"
                className="px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              />
              <button
                type="submit"
                className="sm:col-span-3 py-2 px-4 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] hover:bg-[var(--surface-hover)] text-sm font-medium text-[var(--ink)] transition-colors"
              >
                Generate share link
              </button>
            </form>

            {loading ? (
              <div className="mt-3">
                <SkeletonRows rows={2} />
              </div>
            ) : links.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--ink-muted)]">No public links created yet.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {links.map((link) => (
                  <div
                    key={link.id}
                    className="p-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-[var(--ink)] truncate">/s/{link.token}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                        <span className="capitalize">{link.permission}</span>
                        {link.has_password === 1 && (
                          <span className="inline-flex items-center gap-1 text-[var(--warning)]">
                            <Lock className="w-3 h-3" /> Password
                          </span>
                        )}
                        {link.expires_at && (
                          <span>Expires {new Date(link.expires_at).toLocaleDateString()}</span>
                        )}
                        <span>{link.views} views · {link.download_count}{link.max_downloads ? ' / '+link.max_downloads : ''} downloads {link.last_access && ' · Last access '+new Date(link.last_access).toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ShareQR token={link.token}/>
                      <button
                        type="button"
                        onClick={() => copyLink(link.token, link.id)}
                        className="px-2.5 py-1.5 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1"
                      >
                        {copiedId === link.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevokeLink(link.id)}
                        aria-label="Revoke share link"
                        className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
