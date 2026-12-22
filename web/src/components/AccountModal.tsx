"use client";

import {Theme} from "./WorkspaceExtras";
import { HumanCheck, type Proof } from "./HumanCheck";
import React, { useEffect, useState } from "react";
import { PasswordForm } from "./PasswordForm";
import { LayoutGrid, ShieldCheck, HardDrive, LockKeyhole, ChevronRight, MailCheck, Trash2, X } from "lucide-react";
import { Security } from "./Security";
import {Support} from "./Support";
import { UsageBreakdown } from "./UsageBreakdown";
import { StoragePlan } from "./StoragePlan";
import { formatBytes, DriveUser, StorageUsage } from "@/lib/format";

interface AccountModalProps {
  usage: StorageUsage;
  onUsage: (usage:StorageUsage)=>void;
  open: boolean;
  user: DriveUser;
  onClose: () => void;
  onDeleted: () => void;
}

export function AccountModal({ open, user, usage, onUsage, onClose, onDeleted }: AccountModalProps) {
  const dialog=React.useRef<HTMLDialogElement>(null);
  const [page,setPage]=useState("Overview");
  const [optIn, setOptIn] = useState(Boolean(user.marketingOptIn));
  const [human,setHuman]=useState<Proof|null>(null);
  const [revision,setRevision]=useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setPage("Overview");setHuman(null);
    setConfirmDelete(false);
    setStatus(null);
  }, [user, open]);

  useEffect(() => {
    const panel=dialog.current;
    if(open)panel?.showModal();
    return ()=>panel?.close();
  }, [open]);

  if (!open) return null;

  async function toggleOptIn(next: boolean) {
    setSaving(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketingOptIn: next }),
      });
      if (!res.ok) throw Error();
      setOptIn(next);
      setStatus(next ? "Subscribed to optional updates." : "Unsubscribed from optional updates.");
    } catch {setStatus("Could not save your preference. Try again.");}
    finally {setSaving(false);}
  }

  async function handleDeleteAccount() {
    setSaving(true);
    try {
      const res=await fetch("/api/account",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({human})});
      if(res.ok){onDeleted();return}
      setStatus((await res.json()).error||"Could not delete account.");
    } catch {setStatus("Connection interrupted. Check account status.")}
    finally {setSaving(false);setHuman(null);setRevision(n=>n+1)}
  }

  const percent=Math.min(100,Math.round(100*usage.usedBytes/Math.max(1,usage.quotaBytes)));
  const sections = [
    ["Overview",LayoutGrid],["Security",ShieldCheck],["Storage",HardDrive],["Privacy",LockKeyhole]
  ] as const;
  const card="rounded-xl border border-[var(--line)] p-4";
  return (
    <dialog ref={dialog} aria-label="Drive settings" onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose()}}
      className="m-auto w-[94vw] max-w-4xl max-h-[92dvh] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl backdrop:bg-black/50">
      <div className="flex h-[min(640px,90dvh)] flex-col">
        <header className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
          <h2 className="text-lg font-semibold tracking-tight">Drive settings</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" className="rounded-lg p-2 hover:bg-[var(--surface-muted)]"><X size={18}/></button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav aria-label="Settings sections" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--line)] bg-[var(--bg)] p-2 sm:w-48 sm:flex-col sm:border-b-0 sm:border-r sm:p-3">
            {sections.map(([title,Icon])=><button key={title} type="button" aria-current={page===title?"page":undefined}
              className={"flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium "+(page===title?"bg-[var(--surface)] shadow-sm ring-1 ring-[var(--line)]":"text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]")}
              onClick={()=>{setPage(title);setConfirmDelete(false);setHuman(null);setStatus(null)}}>
              <Icon size={16}/>{title}
            </button>)}
          </nav>
          <div key={page} className="min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-7">
            <h3 className="text-xl font-semibold tracking-tight">{page}</h3>
            {page==="Overview"&&<>
              <div className="flex items-center gap-4 py-2">
                <span className="grid size-14 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-xl font-semibold text-[var(--on-accent)]">{user.name.slice(0,1).toUpperCase()}</span>
                <div className="min-w-0 break-words">
                  <div className="font-semibold">{user.name}</div>
                  <p className="text-sm text-[var(--ink-muted)]">{user.email}</p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">{user.role==="admin"?"Administrator":"Member"} · Joined {new Date(user.createdAt).toLocaleDateString()}</p>
                </div>
              </div>
              <button type="button" onClick={()=>setPage("Storage")} className={card+" block w-full text-left hover:bg-[var(--bg)]"}>
                <span className="flex items-center justify-between text-sm font-medium">Storage usage <ChevronRight size={16}/></span>
                <span className="my-3 block h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <span className="block h-full rounded-full bg-[var(--accent)]" style={{width:percent+"%"}}/>
                </span>
                <span className="text-xs text-[var(--ink-muted)]">{formatBytes(usage.usedBytes)} of {formatBytes(usage.quotaBytes)} used · {usage.fileCount} files</span>
              </button>
              <div className={card}><Theme/></div>
              <a href="https://accounts.f0undrteam.site/profile" className={card+" flex justify-between text-sm"}>Open f0undr Accounts <ChevronRight size={16}/></a>
              <a href="/status" target="_blank" rel="noopener" className={card+" flex justify-between text-sm"}>Service status <ChevronRight size={16}/></a>
              <button type="button" className={card+" flex w-full items-center justify-between gap-3 text-left text-sm hover:bg-[var(--bg)]"} onClick={()=>setPage("Security")}>
                <ShieldCheck size={18}/><span className="flex-1">Password, account key and devices</span><ChevronRight size={16}/>
              </button>
            </>}
            {page==="Security"&&<>
              <div className={card}><PasswordForm email={user.email}/></div>
              <Security/>
            </>}
            {page==="Storage"&&<><StoragePlan onUsage={onUsage}/><UsageBreakdown/></>}
            {page==="Privacy"&&<>
              <Support/>
              {status && (
                <div role="status" className="p-3 rounded-lg bg-[var(--surface-muted)] text-sm">
                  {status}
                </div>
              )}

              <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--bg)] space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <MailCheck className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Product updates</span>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  {optIn
                    ? "You are opted in to optional product updates."
                    : "You are unsubscribed from optional emails."}
                </p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => toggleOptIn(!optIn)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                >
                  {optIn ? "Unsubscribe" : "Opt in to updates"}
                </button>
              </div>

              <div className="p-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)]/40 space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--danger)]">
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Delete Account &amp; Data</span>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  Permanently erases your profile, folders, stored files, share links, and logs. This cannot be undone.
                </p>
                {confirmDelete&&<HumanCheck key={revision} purpose="account-delete" onChange={setHuman}/>}
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3 py-1.5 rounded-lg bg-[var(--danger)] text-white text-xs font-medium"
                  >
                    Delete my account
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving||!human}
                      onClick={handleDeleteAccount}
                      className="px-3 py-1.5 rounded-lg bg-[var(--danger)] text-white text-xs font-medium"
                    >
                      {saving ? "Deleting..." : "Confirm permanent deletion"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </>}
          </div>
        </div>
      </div>
    </dialog>
  );
}
