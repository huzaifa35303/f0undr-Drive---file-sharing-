"use client";

import { useEffect, useState } from "react";
import { formatBytes, StorageUsage } from "@/lib/format";

export type Choice = {
  id: string;
  gb: number;
  status: "active" | "pending" | "approved" | "rejected";
  reason: string;
  adminReason?: string;
};

const field = "block w-full mt-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2";
const button = "rounded-lg px-4 py-2 bg-[var(--accent)] text-white font-medium disabled:opacity-50";

async function send(method: string, body?: object) {
  const res = await fetch("/api/storage", {method, cache:"no-store", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)});
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}

export function StoragePlan({initial, onUsage}: {initial?: StorageUsage; onUsage:(usage: StorageUsage)=>void}) {
  const [usage,setUsage] = useState(initial);
  const [choice,setChoice] = useState<Choice|null>(null);
  const [gb,setGb] = useState(0);
  const [reason,setReason] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(()=>{
    if (initial) return;
    let live = true;
    send("GET").then(data=>{
      if (live) {setChoice(data.choice); setUsage(data.usage); onUsage(data.usage);}
    }).catch(()=>{if(live) setError("Could not load storage. Reopen settings to retry.");});
    return ()=>{live=false;};
  },[initial,onUsage]);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const data = await send("POST",{gb,reason,previousId:choice?.id});
      setChoice(data.choice);
      setUsage(data.usage);
      setGb(0);
      setReason("");
      onUsage(data.usage);
    } catch(e) {setError(e instanceof Error ? e.message : "Try again.");}
    finally {setBusy(false);}
  }

  return <section className="space-y-3 text-sm fd-key-step">
    <h2 className="font-semibold text-lg">{initial ? "Choose your storage" : "Storage plan"}</h2>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!usage ? !error && <p role="status">Loading storage…</p> : <>
      <p className="text-[var(--ink-muted)]">{formatBytes(usage.usedBytes)} used · {formatBytes(usage.quotaBytes)} available in your plan</p>
      {choice && <div role="status" className="rounded-xl p-3 bg-[var(--surface-muted)] break-words">
        <strong>{choice.gb} GB · {choice.status}</strong>
        {choice.reason && <p className="mt-1">Your reason — {choice.reason}</p>}
        {choice.adminReason && <p className="mt-1">Admin response — {choice.adminReason}</p>}
        {choice.status==="pending" && <p className="mt-1">Your current limit stays in place until approval.</p>}
      </div>}
      {choice?.status!=="pending" && <>
        <label className="block font-medium">Storage size
          <select className={field} value={gb} onChange={e=>setGb(Number(e.target.value))} disabled={busy}>
            <option disabled value={0}>Select a size</option>
            {[1,5,25,100,500].map(n=><option key={n} value={n} disabled={usage.usedBytes>n*1024**3}>{n} GB{usage.usedBytes>n*1024**3?" · below current usage":""}</option>)}
          </select>
        </label>
        <p className="text-xs text-[var(--ink-muted)]">1 GB and 5 GB apply immediately. Larger plans need admin approval. Track requests in Account settings.</p>
        {gb>5 && <label className="block">Why do you need {gb} GB?
          <textarea className={field} rows={3} required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/>
        </label>}
        {gb>0 && gb*1024**3<usage.quotaBytes && <p>This will lower your limit to {gb} GB{gb>5?" if approved":""}.</p>}
        <button type="button" className={button} disabled={busy||!gb||(gb>5&&!reason.trim())} onClick={save}>
          {busy?"Saving…":gb>5?"Request "+gb+" GB":"Apply plan"}
        </button>
      </>}
    </>}
  </section>;
}

export function ReviewStorage({userId,choice,reload}:{userId:string;choice:Choice;reload:()=>void}) {
  const [reason,setReason] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function decide(status:"approved"|"rejected") {
    setBusy(true);
    try {
      await send("PATCH",{userId,requestId:choice.id,status,reason});
      reload();
    } catch(e) {setError(e instanceof Error ? e.message : "Try again."); setBusy(false);}
  }
  return <div className="space-y-2">
    <label className="block">Reason for your decision (visible to the user)
      <textarea className={field} rows={2} maxLength={1000} required value={reason} onChange={e=>setReason(e.target.value)}/>
    </label>
    {error && <p role="alert">{error}</p>}
    <button className={button} disabled={busy||!reason.trim()} onClick={()=>decide("approved")}>Approve</button>
    <button className="ml-3 rounded-lg border px-4 py-2 text-red-600 disabled:opacity-50" disabled={busy||!reason.trim()} onClick={()=>decide("rejected")}>Reject</button>
  </div>;
}
