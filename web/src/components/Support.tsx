"use client";

import {useEffect,useState} from "react";
import {send} from "./Library";

type Ticket={id:string;message:string;reply:string|null;created:string;email?:string};
export function Support({admin=false}:{admin?:boolean}){
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!open)return;
    let active=true;
    send({action:"tickets",admin}).then(data=>{if(active)setTickets(data)}).catch(()=>{if(active)setError("Unable to load support requests.")});
    return()=>{active=false};
  },[open,admin]);
  async function submit(form:HTMLFormElement,id?:string){
    setBusy(true);setError("");
    try{
      const rows=await send({action:id?"reply":"ticket",id,text:new FormData(form).get("message")});
      setTickets(rows);
      form.reset();
    }catch(e){setError(String(e))}
    finally{setBusy(false)}
  }
  function editor(id?:string){
    return <form className="my-3 space-y-2" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget,id)}}>
      <textarea name="message" required maxLength={1500} aria-label={id?"Reply":"Describe the issue"} placeholder={id?"Reply and close":"Describe the issue. Leave out passwords and codes."} className="w-full rounded-lg border border-[var(--line)] p-3 bg-[var(--bg)]"/>
      <button className="rounded-lg border border-[var(--line)] px-3 py-2" disabled={busy}>{id?"Reply and close":"Send to admin"}</button>
    </form>;
  }
  return <details onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-xl border border-[var(--line)] p-4 text-sm md:col-span-2">
    <summary className="cursor-pointer font-medium">Support requests</summary>
    {error&&<p role="alert">{error}</p>}
    {!admin&&editor()}
    {tickets.map(t=><article className="space-y-2 break-words border-t border-[var(--line)] py-3" key={t.id}>
      <small>{t.email} {new Date(t.created).toLocaleString()} · {t.reply?"Resolved":"Open"}</small>
      <p>{t.message}</p>
      {t.reply?<p className="rounded-lg bg-[var(--surface-muted)] p-3">{t.reply}</p>:admin&&editor(t.id)}
    </article>)}
    {!tickets.length&&<p className="mt-3">No requests to display.</p>}
  </details>;
}
