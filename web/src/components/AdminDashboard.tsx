"use client";

import {AdminTools} from "./AdminTools";
import { ProfileSkeleton } from "./DriveLoaders";
import {ReviewForm} from "./Security";
import { Choice, ReviewStorage } from "./StoragePlan";
import { updateMessage } from "@/lib/verificationMessage";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Download,
  Files,
  Folder,
  HardDrive,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  ScrollText,
  Shield,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { DriveUser, formatBytes, formatRelativeDate } from "@/lib/format";
import { SkeletonRows } from "./LoadingUI";

interface AdminOverview {
  metrics: {
    totalUsers: number;
    totalQuotaBytes: number;
    totalFiles: number;
    totalUsedBytes: number;
    trashedFiles: number;
    totalFolders: number;
    activeLinks: number;
    totalLinkDownloads: number;
  };
  breakdown: {
    imagesBytes: number;
    mediaBytes: number;
    docsBytes: number;
    otherBytes: number;
  };
  securityEvents: Array<{id:string;email:string;message:string;created_at:string}>;
  recentLogs: Array<{
    id: string;
    action: string;
    resource_type: string;
    resource_name: string;
    details: string | null;
    created_at: string;
    user_name: string;
    user_email: string;
  }>;
}

interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  marketing_opt_in: number;
  email_verified: number;
  access_state:string; epoch:number; appeal:string|null; failed_keys:number;
  choice: Choice | null;
  storage_quota_bytes: number;
  used_bytes: number;
  file_count: number;
  folder_count: number;
  created_at: string;
}

interface AdminFileRow {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  trashed_at: string | null;
  updated_at: string;
  owner_name: string;
  owner_email: string;
}

interface AdminShareRow {
  id: string;
  token: string;
  resource_type: string;
  resource_name: string;
  permission: string;
  has_password: number;
  expires_at: string | null;
  download_count: number;
  created_at: string;
  owner_email: string;
}

interface InspectedUserDetails {
  user: AdminUserRow;
  folders: Array<{ id: string; name: string; updated_at: string; trashed_at: string | null }>;
  files: Array<{
    id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
    trashed_at: string | null;
    updated_at: string;
  }>;
  shareLinks: Array<{
    id: string;
    token: string;
    resource_type: string;
    resource_name: string;
    permission: string;
    has_password: number;
    download_count: number;
    created_at: string;
  }>;
  activities: Array<{
    id: string;
    action: string;
    resource_type: string;
    resource_name: string;
    details: string | null;
    created_at: string;
  }>;
  logs: Array<{
    id: string;
    level: string;
    event: string;
    message: string;
    created_at: string;
  }>;
}

type AdminTab = "manage" | "security" | "requests" | "users" | "files" | "links" | "logs";
type InspectorTab = "files" | "links" | "activity" | "logs";

export function AdminDashboard({ currentUser }: { currentUser: DriveUser }) {
  const [tab, setTab] = useState<AdminTab>("users");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [files, setFiles] = useState<AdminFileRow[]>([]);
  const [shareLinks, setShareLinks] = useState<AdminShareRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [audience,setAudience] = useState("all");
  const [headline,setHeadline] = useState("");
  const [draft,setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const [inspectedUser, setInspectedUser] = useState<InspectedUserDetails | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("files");
  const [loadingInspector, setLoadingInspector] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"user" | "admin">("user");
  const [newQuotaGb, setNewQuotaGb] = useState("5");

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2800);
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, usrRes, modRes] = await Promise.all([
        fetch("/api/admin/overview"),
        fetch("/api/admin/users"),
        fetch("/api/admin/moderation"),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (usrRes.ok) {
        const d = await usrRes.json();
        setUsers(d.users ?? []);
      }
      if (modRes.ok) {
        const d = await modRes.json();
        setFiles(d.files ?? []);
        setShareLinks(d.shareLinks ?? []);
      }
    } catch {
      showToast("Could not refresh dashboard. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setInspectedUser(null);
        setCreateOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function openUserInspector(userId: string) {
    setLoadingInspector(true);
    setInspectorTab("files");
    try {
      const res = await fetch(`/api/admin/users/${userId}`);
      if (res.ok) {
        const data = await res.json();
        setInspectedUser(data);
      }
    } catch {
      showToast("Could not load account details.");
    } finally {
      setLoadingInspector(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        quotaGb: Number(newQuotaGb) || 5,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Failed to create user.");
      return;
    }
    setCreateOpen(false);
    setNewName("");
    setNewEmail("");
    setNewPassword("");
    setNewQuotaGb("5");
    showToast("User account created.");
    loadAll();
  }

  async function handleUpdateUser(id: string, patch: { role?: "admin" | "user" }) {
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Update failed.");
      return;
    }
    showToast("Account updated.");
    loadAll();
  }

  async function handleDeleteUser(id: string, email: string) {
    const res = await fetch(`/api/admin/users/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Delete failed.");
      return;
    }
    if (inspectedUser?.user.id === id) setInspectedUser(null);
    showToast(`Deleted ${email}.`);
    loadAll();
  }

  async function handlePurgeFile(fileId: string, name: string) {
    const res = await fetch(`/api/admin/moderation?fileId=${fileId}`, { method: "DELETE" });
    if (res.ok) {
      showToast(`Purged ${name}.`);
      loadAll();
      if (inspectedUser) openUserInspector(inspectedUser.user.id);
    }
  }

  async function handleRevokeLink(linkId: string) {
    const res = await fetch(`/api/admin/moderation?linkId=${linkId}`, { method: "DELETE" });
    if (res.ok) {
      showToast("Share link revoked.");
      loadAll();
      if (inspectedUser) openUserInspector(inspectedUser.user.id);
    }
  }

  const subscribers = users.filter(u=>Number(u.marketing_opt_in)===1);
  const verifiedSubscribers = subscribers.filter(u=>Number(u.email_verified)===1);
  const audienceUsers = audience==="verified" ? verifiedSubscribers : audience==="subscribed" ? subscribers :
    audience==="off" ? users.filter(u=>!Number(u.marketing_opt_in)) : users;
  const filteredUsers = audienceUsers.filter(
    (u) =>
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      u.name.toLowerCase().includes(search.toLowerCase())
  );
  const filteredFiles = files.filter(
    (f) =>
      f.name.toLowerCase().includes(search.toLowerCase()) ||
      f.owner_email.toLowerCase().includes(search.toLowerCase())
  );

  const metrics = overview?.metrics;
  const breakdown = overview?.breakdown;
  const totalUsed = Math.max(metrics?.totalUsedBytes ?? 0, 1);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="h-16 bg-[var(--surface)] border-b border-[var(--line)] px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Drive</span>
          </Link>
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <span className="font-semibold text-base">f0undr Drive Admin Panel</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadAll}
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <span className="hidden sm:inline-block text-xs text-[var(--ink-muted)]">
            {currentUser.email}
          </span>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-8 space-y-6">

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Accounts</span>
              <Users className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold">{metrics?.totalUsers ?? 0}</div>
            <div className="mt-1 text-xs text-[var(--ink-muted)]">
              {users.filter((u) => u.role === "admin").length} admin
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Storage Used</span>
              <HardDrive className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold">{formatBytes(metrics?.totalUsedBytes ?? 0)}</div>
            <div className="mt-1 text-xs text-[var(--ink-muted)]">
              of {formatBytes(metrics?.totalQuotaBytes ?? 0)} allocated
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Files &amp; Folders</span>
              <Files className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold">{metrics?.totalFiles ?? 0} files</div>
            <div className="mt-1 text-xs text-[var(--ink-muted)]">
              {metrics?.totalFolders ?? 0} active folders · {metrics?.trashedFiles ?? 0} trashed
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Public Share Links</span>
              <Link2 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-semibold">{metrics?.activeLinks ?? 0}</div>
            <div className="mt-1 text-xs text-[var(--ink-muted)]">
              {metrics?.totalLinkDownloads ?? 0} total downloads
            </div>
          </div>
        </div>

        {breakdown && (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-sm font-semibold">Storage by File Category</span>
              <div className="flex flex-wrap gap-4 text-xs text-[var(--ink-muted)]">
                <span>Documents &amp; Code: {formatBytes(breakdown.docsBytes)}</span>
                <span>Images: {formatBytes(breakdown.imagesBytes)}</span>
                <span>Media: {formatBytes(breakdown.mediaBytes)}</span>
                <span>Other: {formatBytes(breakdown.otherBytes)}</span>
              </div>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--surface-muted)] overflow-hidden flex">
              <div style={{ width: `${(breakdown.docsBytes / totalUsed) * 100}%` }} className="bg-[var(--accent)]" />
              <div style={{ width: `${(breakdown.imagesBytes / totalUsed) * 100}%` }} className="bg-[#0f766e]" />
              <div style={{ width: `${(breakdown.mediaBytes / totalUsed) * 100}%` }} className="bg-[#b45309]" />
              <div style={{ width: `${(breakdown.otherBytes / totalUsed) * 100}%` }} className="bg-[#64748b]" />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 bg-[var(--surface)] p-1 rounded-xl border border-[var(--line)]">
            {[
              { id: "users" as const, label: `Users (${users.length})` },
              { id: "files" as const, label: `Files (${files.length})` },
              { id: "links" as const, label: `Share Links (${shareLinks.length})` },
              { id: "logs" as const, label: "System Activity" },
              { id: "manage" as const, label:"Management" },
              { id: "security" as const, label: "Account security ("+users.filter(u=>u.access_state==="review"||u.appeal).length+")" },
              { id: "requests" as const, label: "Storage requests ("+users.filter(u=>u.choice?.status==="pending").length+")" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={tab===item.id} onClick={() => setTab(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  tab === item.id
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(tab === "users" || tab === "files") && (
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === "users" ? "Filter users..." : "Filter files or owner..."}
                className="px-3 py-2 text-xs rounded-lg border border-[var(--line)] bg-[var(--surface)] w-56"
              />
            )}
            {tab === "users" && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add user</span>
              </button>
            )}
          </div>
        </div>

        {loading && overview && <div role="status" aria-label="Refreshing dashboard" className="fd-loading-line"/>}
        {loading && !overview ? (
          tab==="users"?<ProfileSkeleton/>:<SkeletonRows rows={5} />
        ) : tab==="manage" ? <AdminTools users={users} me={currentUser.id} reload={loadAll}/> : tab==="security" ? (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
          <h2 className="font-semibold">Account security</h2>
          {users.length>0&&users.filter(u=>u.role==="admin"&&u.access_state==="active").length<2&&<p className="text-sm text-[var(--warning)]">Only one active administrator. Add a second trusted admin who can review your account if you get locked out.</p>}
          <p className="text-sm">{users.filter(u=>u.access_state==="review").length} under review · {users.filter(u=>u.access_state==="blocked").length} blocked · {users.filter(u=>u.appeal).length} appeals</p>
          <details><summary className="cursor-pointer text-sm">Recent security activity</summary>
            {overview?.securityEvents?.map(e=><p key={e.id} className="break-words py-2 text-xs border-b border-[var(--line)]">{new Date(e.created_at).toLocaleString()} · {e.email} · {e.message}</p>)}
          </details>
          {users.map(u=>u.access_state!=="active"&&<article className="space-y-2 border-t border-[var(--line)] pt-4 break-words" key={u.id+":"+u.epoch}>
            <strong>{u.email} · {u.access_state}</strong>
            <p>{u.appeal||"No appeal submitted"}</p>
            <ReviewForm target={u} done={loadAll}/>
          </article>)}
        </section>
        ) : tab==="requests" ? (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
          <h2 className="font-semibold">Storage requests</h2>
          {!users.some(u=>u.choice?.status==="pending")&&<p className="text-sm text-[var(--ink-muted)]">No pending storage requests.</p>}
          {users.map(u=>u.choice?.status==="pending" && <article key={u.choice.id} className="border-t border-[var(--line)] pt-4 space-y-2 text-sm break-words">
            <strong>{u.email} · {formatBytes(Number(u.storage_quota_bytes))} → {u.choice.gb} GB</strong>
            <p>{u.choice.reason}</p>
            {u.id===currentUser.id ? <p>Another admin must review your request.</p> : <ReviewStorage userId={u.id} choice={u.choice} reload={loadAll}/>}
          </article>)}
        </section>
        ) : tab === "users" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <label htmlFor="update-audience" className="font-medium">Email updates</label>
              <select id="update-audience" value={audience} onChange={e=>setAudience(e.target.value)} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                <option value="all">All users ({users.length})</option>
                <option value="subscribed">Subscribed ({subscribers.length})</option>
                <option value="verified">Subscribed and verified ({verifiedSubscribers.length})</option>
                <option value="off">Not subscribed ({users.length-subscribers.length})</option>
              </select>
              <span className="text-xs text-[var(--ink-muted)]">{subscribers.length-verifiedSubscribers.length} subscribers awaiting email verification</span>
            </div>
            <details className="rounded-xl border border-[var(--line)] p-4 text-sm">
              <summary className="cursor-pointer font-medium">Preview an update email</summary>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <div className="space-y-3">
                  <label className="block">Subject
                    <input value={headline} maxLength={100} onChange={e=>setHeadline(e.target.value)} placeholder="What’s new in Drive" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3"/>
                  </label>
                  <label className="block">Update
                    <textarea value={draft} maxLength={3000} rows={7} onChange={e=>setDraft(e.target.value)} placeholder="Tell subscribers what changed." className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3"/>
                  </label>
                  <p className="text-xs text-[var(--ink-muted)]">Preview only. This draft isn’t saved or sent.</p>
                </div>
                <iframe title="Update email preview" sandbox="" className="h-96 w-full rounded-xl" srcDoc={updateMessage(headline,draft).html}/>
              </div>
            </details>
            {!filteredUsers.length && <p role="status" className="py-3 text-sm">No users match these filters.</p>}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[var(--bg)] border-b border-[var(--line)] text-xs text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Storage Usage</th>
                    <th className="py-3 px-4 font-medium">Quota</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredUsers.map((u) => {
                    const quotaGb = Math.max(1, Math.round(u.storage_quota_bytes / (1024 * 1024 * 1024)));
                    return (
                      <tr key={u.id} className="hover:bg-[var(--bg)]">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => openUserInspector(u.id)}
                            className="text-left group"
                          >
                            <div className="font-medium text-[var(--accent)] group-hover:underline">
                              {u.name}
                            </div>
                            <div className="text-xs text-[var(--ink-muted)]">{u.email}</div>
                            <div className="mt-1 text-xs text-[var(--ink-muted)]">{Number(u.marketing_opt_in) ? "Subscribed" : "Not subscribed"} · {Number(u.email_verified) ? "Email verified" : "Email unverified"}</div>
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            disabled={u.id === currentUser.id}
                            onChange={(e) =>
                              handleUpdateUser(u.id, { role: e.target.value as "admin" | "user" })
                            }
                            className="px-2.5 py-1 text-xs rounded-md border border-[var(--line)] bg-[var(--surface)] disabled:opacity-60"
                          >
                            <option value="user">User</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--ink-muted)]">
                          {formatBytes(u.used_bytes)} · {u.file_count} files · {u.folder_count} folders
                        </td>
                        <td className="py-3 px-4">
                          {u.id===currentUser.id ? <span title="Another admin can change your quota">{quotaGb} GB</span> :
                            u.choice?.status==="pending" ? <button className="underline whitespace-nowrap" onClick={()=>setTab("requests")}>{quotaGb} GB · Review</button> :
                            <QuotaEditor key={u.choice?.id??u.id} user={u} current={quotaGb} refresh={loadAll}/>}

                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => openUserInspector(u.id)}
                            className="px-2.5 py-1 rounded-md border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            disabled={u.id === currentUser.id}
                            onClick={() => handleDeleteUser(u.id, u.email)}
                            aria-label={`Delete ${u.email}`}
                            title={u.id === currentUser.id ? "Cannot delete active admin" : "Delete user"}
                            className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : tab === "files" ? (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[var(--bg)] border-b border-[var(--line)] text-xs text-[var(--ink-muted)]">
                <tr>
                  <th className="py-3 px-4 font-medium">File</th>
                  <th className="py-3 px-4 font-medium">Owner</th>
                  <th className="py-3 px-4 font-medium">Size</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filteredFiles.map((f) => (
                  <tr key={f.id} className="hover:bg-[var(--bg)]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--ink)]">{f.name}</div>
                      <div className="text-xs text-[var(--ink-muted)]">{f.mime_type}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--ink-muted)]">{f.owner_email}</td>
                    <td className="py-3 px-4 text-xs text-[var(--ink-muted)]">{formatBytes(f.size_bytes)}</td>
                    <td className="py-3 px-4 text-xs">
                      {f.trashed_at ? (
                        <span className="px-2 py-0.5 rounded bg-[var(--danger-soft)] text-[var(--danger)]">
                          Trashed
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[var(--success-soft)] text-[var(--success)]">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handlePurgeFile(f.id, f.name)}
                        aria-label={`Purge ${f.name}`}
                        title="Purge file"
                        className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredFiles.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-[var(--ink-muted)]">
                      No matching files found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : tab === "links" ? (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[var(--bg)] border-b border-[var(--line)] text-xs text-[var(--ink-muted)]">
                <tr>
                  <th className="py-3 px-4 font-medium">Resource</th>
                  <th className="py-3 px-4 font-medium">Owner</th>
                  <th className="py-3 px-4 font-medium">Security</th>
                  <th className="py-3 px-4 font-medium">Downloads</th>
                  <th className="py-3 px-4 font-medium text-right">Revoke</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {shareLinks.map((link) => (
                  <tr key={link.id} className="hover:bg-[var(--bg)]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--ink)]">{link.resource_name}</div>
                      <Link
                        href={`/s/${link.token}`}
                        className="text-xs font-mono text-[var(--accent)] hover:underline"
                      >
                        /s/{link.token}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--ink-muted)]">{link.owner_email}</td>
                    <td className="py-3 px-4 text-xs text-[var(--ink-muted)]">
                      <span className="capitalize">{link.permission}</span>
                      {link.has_password === 1 && (
                        <span className="inline-flex items-center gap-1 ml-2 text-[var(--warning)]">
                          <Lock className="w-3 h-3" aria-hidden="true" /> Protected
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--ink-muted)]">{link.download_count}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleRevokeLink(link.id)}
                        aria-label={`Revoke link ${link.token}`}
                        className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                        title="Revoke link"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {shareLinks.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-[var(--ink-muted)]">
                      No active public share links.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line)]">
            {(overview?.recentLogs ?? []).map((log) => (
              <div key={log.id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Activity className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                    <span className="font-medium">{log.user_email}</span>
                    <span className="text-[var(--ink-muted)] capitalize">{log.action.replace(/_/g, " ")}</span>
                    <span className="font-medium truncate">{log.resource_name}</span>
                  </div>
                  {log.details && <div className="text-xs text-[var(--ink-muted)] mt-0.5 ml-5">{log.details}</div>}
                </div>
                <span className="text-xs text-[var(--ink-muted)] shrink-0">
                  {formatRelativeDate(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </main>

      {(inspectedUser || loadingInspector) && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="User inspector"
          onClick={() => setInspectedUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-[var(--line)] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--ink)]">
                  {inspectedUser ? inspectedUser.user.name : "Loading user..."}
                </h2>
                {inspectedUser && (
                  <p className="text-xs text-[var(--ink-muted)]">
                    {inspectedUser.user.email} · {inspectedUser.files.length} files ·{" "}
                    {inspectedUser.folders.length} folders · {inspectedUser.shareLinks.length} share links
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectedUser(null)}
                aria-label="Close user inspector"
                className="px-3 py-1.5 rounded-lg border border-[var(--line)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>

            {loadingInspector ? (
              <div className="p-6">
                <ProfileSkeleton/>
              </div>
            ) : inspectedUser ? (
              <>
                <div className="px-6 pt-3 border-b border-[var(--line)] flex gap-2 bg-[var(--bg)]">
                  {[
                    { id: "files" as const, label: `Files & Folders (${inspectedUser.files.length + inspectedUser.folders.length})` },
                    { id: "links" as const, label: `Share Links (${inspectedUser.shareLinks.length})` },
                    { id: "activity" as const, label: `Activity (${inspectedUser.activities.length})` },
                    { id: "logs" as const, label: `Logs (${inspectedUser.logs.length})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setInspectorTab(t.id)}
                      className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                        inspectorTab === t.id
                          ? "border-[var(--accent)] text-[var(--accent)]"
                          : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="p-6 overflow-y-auto flex-1 space-y-3">
                  {inspectorTab === "files" && (
                    <div className="space-y-4">
                      {inspectedUser.folders.length > 0 && (
                        <div>
                          <h3 className="text-xs font-semibold text-[var(--ink-muted)] mb-2">Folders</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {inspectedUser.folders.map((fld) => (
                              <div
                                key={fld.id}
                                className="p-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] flex items-center justify-between text-xs"
                              >
                                <span className="flex items-center gap-2 font-medium">
                                  <Folder className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                                  {fld.name}
                                </span>
                                <span className="text-[var(--ink-muted)]">{formatRelativeDate(fld.updated_at)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div>
                        <h3 className="text-xs font-semibold text-[var(--ink-muted)] mb-2">Files</h3>
                        {inspectedUser.files.length === 0 ? (
                          <p className="text-xs text-[var(--ink-muted)]">No files uploaded.</p>
                        ) : (
                          <div className="divide-y divide-[var(--line)] border border-[var(--line)] rounded-xl">
                            {inspectedUser.files.map((f) => (
                              <div key={f.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                                <div className="min-w-0">
                                  <div className="font-medium text-[var(--ink)] truncate">{f.name}</div>
                                  <div className="text-[var(--ink-muted)]">
                                    {formatBytes(f.size_bytes)} · {f.mime_type}
                                    {f.trashed_at ? " · Trashed" : ""}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <a
                                    href={`/api/files/${f.id}/content?download=1`}
                                    className="p-1.5 rounded hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                                    title="Download"
                                    aria-label={`Download ${f.name}`}
                                  >
                                    <Download className="w-4 h-4" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handlePurgeFile(f.id, f.name)}
                                    className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                                    title="Purge file"
                                    aria-label={`Purge ${f.name}`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {inspectorTab === "links" && (
                    <div className="space-y-2">
                      {inspectedUser.shareLinks.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">No share links created by this user.</p>
                      ) : (
                        inspectedUser.shareLinks.map((l) => (
                          <div
                            key={l.id}
                            className="p-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-medium text-[var(--ink)]">{l.resource_name}</div>
                              <div className="font-mono text-[var(--accent)]">/s/{l.token}</div>
                              <div className="text-[var(--ink-muted)]">
                                {l.permission} · {l.download_count} downloads
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRevokeLink(l.id)}
                              className="px-2.5 py-1 rounded bg-[var(--danger-soft)] text-[var(--danger)] font-medium"
                            >
                              Revoke
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {inspectorTab === "activity" && (
                    <div className="divide-y divide-[var(--line)] border border-[var(--line)] rounded-xl">
                      {inspectedUser.activities.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[var(--ink-muted)]">No activity recorded.</div>
                      ) : (
                        inspectedUser.activities.map((a) => (
                          <div key={a.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <span className="font-medium capitalize">{a.action.replace(/_/g, " ")}</span>{" "}
                              <span className="text-[var(--ink-muted)]">{a.resource_type}</span>{" "}
                              <span className="font-medium">{a.resource_name}</span>
                            </div>
                            <span className="text-[var(--ink-muted)] shrink-0">
                              {formatRelativeDate(a.created_at)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {inspectorTab === "logs" && (
                    <div className="divide-y divide-[var(--line)] border border-[var(--line)] rounded-xl">
                      {inspectedUser.logs.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[var(--ink-muted)]">No system logs for this user.</div>
                      ) : (
                        inspectedUser.logs.map((lg) => (
                          <div key={lg.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <ScrollText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                              <span className="font-mono px-1.5 py-0.5 rounded bg-[var(--surface-muted)]">
                                {lg.event}
                              </span>
                              <span className="truncate">{lg.message}</span>
                            </div>
                            <span className="text-[var(--ink-muted)] shrink-0">
                              {formatRelativeDate(lg.created_at)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateUser}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Provision User Account</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              placeholder="Full name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--line)]"
            />
            <input
              type="email"
              required
              placeholder="Email address"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--line)]"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--line)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as "user" | "admin")}
                className="px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              >
                <option value="user">Standard User</option>
                <option value="admin">Admin</option>
              </select>
              <select
                value={newQuotaGb}
                onChange={(e) => setNewQuotaGb(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)]"
              >
                <option value="1">1 GB Quota</option>
                <option value="5">5 GB Quota</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-[var(--line)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium"
              >
                Create User
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#111827] text-white text-sm shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function QuotaEditor({user,current,refresh}:{user:AdminUserRow;current:number;refresh:()=>void}){
  const [open,setOpen]=useState(false);
  const [days,setDays]=useState("");
  const [amount,setAmount]=useState(String(current));
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const gb=Number(amount);
  const minimum=Math.max(1,Math.ceil(Number(user.used_bytes)/1024**3));
  async function save(e:React.FormEvent){
    e.preventDefault();
    setBusy(true);
    try{
      const res=await fetch("/api/storage",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        action:"assign",days:days?Number(days):undefined,userId:user.id,gb,reason,previousId:user.choice?.id??null,previousBytes:Number(user.storage_quota_bytes)
      })});
      if(!res.ok){setError((await res.json()).error);return;}
      setOpen(false);
      refresh();
    }catch{setError("Could not confirm the new quota. Refresh and try again.");}
    finally{setBusy(false);}
  }
  return <>
    <button type="button" aria-label={"Edit quota for "+user.email} onClick={()=>{setDays("");setAmount(String(current));setReason("");setError("");setOpen(true)}} className="rounded-lg border border-[var(--line)] px-3 py-1.5 whitespace-nowrap hover:bg-[var(--surface-muted)]">{current} GB ▾</button>
    {open&&<dialog ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={e=>{e.preventDefault();if(!busy)setOpen(false)}} aria-label="Edit storage quota" className="m-auto rounded-2xl w-[min(92vw,440px)] bg-[var(--surface)] text-[var(--ink)] p-6 backdrop:bg-black/40 text-left whitespace-normal">
      <form onSubmit={save} className="space-y-4 text-sm">
        <h2 className="font-semibold text-lg">Edit storage quota</h2>
        <p className="break-all">{user.email}</p>
        <p>{formatBytes(Number(user.used_bytes))} used of {current} GB</p>
        <div className="flex flex-wrap gap-2">{[1,5,25,100,500].map(n=><button key={n} type="button" aria-pressed={gb===n} disabled={busy||n<minimum} onClick={()=>setAmount(String(n))} className="rounded-lg border border-[var(--line)] px-2 py-2 aria-pressed:bg-[var(--accent-soft)] disabled:opacity-40">{n} GB</button>)}</div>
        <label className="block">Custom storage (GB)
          <input required type="number" min={minimum} step={1} max={8388607} value={amount} onChange={e=>setAmount(e.target.value)} className="block w-full rounded-lg border border-[var(--line)] p-2 mt-1 bg-[var(--bg)]"/>
        </label>
        <label className="block">Temporary increase in days (blank for permanent)<input type="number" min="1" max="3650" className="block rounded-lg bg-[var(--bg)] p-2" value={days} onChange={e=>setDays(e.target.value)}/></label>
        <label className="block">Reason shown to the user
          <textarea required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} className="block w-full rounded-lg border border-[var(--line)] p-2 mt-1 bg-[var(--bg)]"/>
        </label>
        {error&&<p role="alert" className="text-[var(--danger)]">{error}</p>}
        <div className="flex justify-end gap-4"><button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancel</button>
          <button disabled={busy||!reason.trim()||gb===current||gb<minimum||!Number.isInteger(gb)} className="rounded-lg px-3 py-2 bg-[var(--accent)] text-[var(--on-accent)] disabled:opacity-50">{busy?"Saving…":"Save quota"}</button>
        </div>
      </form>
    </dialog>}
  </>;
}
