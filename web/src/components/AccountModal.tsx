"use client";

import {Theme} from "./WorkspaceExtras";
import { HumanCheck, type Proof } from "./HumanCheck";
import React, { useEffect, useState } from "react";
import { MailCheck, Trash2, X } from "lucide-react";
import { Security } from "./Security";
import { StoragePlan } from "./StoragePlan";
import { DriveUser, StorageUsage } from "@/lib/format";

interface AccountModalProps {
  onUsage: (usage:StorageUsage)=>void;
  open: boolean;
  user: DriveUser;
  onClose: () => void;
  onDeleted: () => void;
}

export function AccountModal({ open, user, onUsage, onClose, onDeleted }: AccountModalProps) {
  const [optIn, setOptIn] = useState(Boolean(user.marketingOptIn));
  const [human,setHuman]=useState<Proof|null>(null);
  const [revision,setRevision]=useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setOptIn(Boolean(user.marketingOptIn));
    setConfirmDelete(false);
    setStatus(null);
  }, [user, open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function toggleOptIn(next: boolean) {
    setSaving(true);
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ marketingOptIn: next }),
    });
    setSaving(false);
    if (res.ok) {
      setOptIn(next);
      setStatus(next ? "Subscribed to optional updates." : "Unsubscribed from optional updates.");
    }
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account and privacy settings"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 shadow-xl space-y-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink)]">Account &amp; Privacy</h2>
            <p className="text-xs text-[var(--ink-muted)]">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account settings"
            className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <Theme/>
        <Security/>
        <StoragePlan onUsage={onUsage}/>
        {status && (
          <div className="p-3 rounded-lg bg-[var(--success-soft)] text-[var(--success)] text-xs">
            {status}
          </div>
        )}

        <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--bg)] space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
            <MailCheck className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <span>Email &amp; Unsubscribe Preference</span>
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
      </div>
    </div>
  );
}
