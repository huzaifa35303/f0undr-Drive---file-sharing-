"use client";

import { useEffect, useRef, useState } from "react";
import { Command, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

type Action = { label: string; run: () => void; detail?: string };

export function QuickActions({ actions, search }: { actions: Action[]; search: (query: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const term = query.trim();
  const matches = actions.filter(a => a.label.toLowerCase().includes(term.toLowerCase())).slice(0, 40);
  if (term) matches.push({ label: "Search Drive for “" + term + "”", run: () => search(term) });
  const index = Math.min(cursor, matches.length - 1);
  function open() {
    if (document.querySelector('dialog[open], [role="dialog"]')) return;
    setQuery("");
    setCursor(0);
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  function execute(action: Action) {
    dialog.current?.close();
    action.run();
  }
  return <>
    <button aria-label="Quick actions" aria-keyshortcuts="Control+k Meta+k" title="Quick actions (Ctrl + K)" onClick={open} className="p-2 rounded-lg hover:bg-[var(--surface-muted)]"><Command size={17}/></button>
    <dialog ref={dialog} aria-label="Drive quick actions" className="m-auto w-[92vw] max-w-lg rounded-2xl bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] shadow-xl backdrop:bg-black/50">
      <div className="flex items-center gap-3 border-b border-[var(--line)] p-4">
        <input aria-label="Search actions and files" className="min-w-0 flex-1 bg-transparent px-1" value={query} placeholder="Find an action, file or folder" onChange={e=>{setQuery(e.target.value);setCursor(0)}} onKeyDown={e=>{
          if (e.key==="Enter" && matches[index]) {e.preventDefault();execute(matches[index])}
          if (e.key==="ArrowDown" || e.key==="ArrowUp") {
            e.preventDefault();
            const next=(index+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length;
            setCursor(next);
            dialog.current?.querySelectorAll("li")[next]?.scrollIntoView({block:"nearest"});
          }
        }}/>
        <button aria-label="Close quick actions" onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </div>
      <ul className="max-h-[55dvh] overflow-y-auto p-2">{matches.map((action,i)=><li key={i}>
        <button className={"flex items-center justify-between gap-3 w-full rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface-hover)] "+(i===index?"bg-[var(--surface-muted)]":"")} onClick={()=>execute(action)}>
          <span className="truncate">{action.label}</span><small>{action.detail}</small>
        </button>
      </li>)}</ul>
    </dialog>
  </>;
}

export function ShareQR({ token }: { token: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url,setUrl] = useState("");
  return <>
    <button className="rounded-md border border-[var(--line)] p-2 text-xs" type="button" aria-label="Show share QR code" onClick={()=>{setUrl(location.origin+"/s/"+token);dialog.current?.showModal()}}>QR</button>
    <dialog ref={dialog} aria-label="Share QR code" className="m-auto rounded-xl p-5 text-center text-[var(--ink)] bg-[var(--surface)] backdrop:bg-black/50" onClick={e=>e.stopPropagation()}>
      {url && <QRCodeSVG value={url} size={216} marginSize={4} level="M" title="Scan to open the shared link"/>}
      <p className="my-3 text-xs">Anyone with this code has the link.</p>
      <button type="button" className="underline" onClick={()=>dialog.current?.close()}>Close</button>
    </dialog>
  </>;
}
