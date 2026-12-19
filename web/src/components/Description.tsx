"use client";

import {useEffect,useRef,useState} from "react";
import {NotebookPen,X} from "lucide-react";

export type DescriptionItem={id:string;name:string;description?:string;owner_id:string};

export function DescriptionButton({item,onOpen}:{item:DescriptionItem;onOpen:()=>void}){
  const label=item.description?"Edit description":"Add description";
  return <button type="button" className="flex items-start gap-2 text-left text-xs leading-5 text-[var(--ink-muted)] hover:text-[var(--accent)] min-w-0 w-full rounded-md py-1" aria-label={label+" for "+item.name} onClick={onOpen}>
    <NotebookPen size={14} className="mt-0.5 shrink-0" aria-hidden="true"/>
    <span className="line-clamp-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.description||label}</span>
  </button>;
}

export function DescriptionDialog({item,type,close,saved}:{item:DescriptionItem;type:"file"|"folder";close:()=>void;saved:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const original=item.description||"";
  const [text,setText]=useState(original);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  async function save(){
    if(busy||text.trim()===original)return;
    setBusy(true);
    setError("");
    try{
      const response=await fetch("/api/description",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({type,id:item.id,description:text,previous:original}),
        signal:AbortSignal.timeout(15000)
      });
      const result=await response.json();
      if(!response.ok){setError(result.error);return;}
      saved();
    }catch{setError("Could not confirm the save. Check your connection and try again.");}
    finally{setBusy(false);}
  }
  return <dialog ref={ref} aria-labelledby="description-heading" onCancel={e=>{e.preventDefault();if(!busy)close();}} className="m-auto w-[min(92vw,460px)] rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] p-6 shadow-xl backdrop:bg-black/40">
    <form className="space-y-4" onSubmit={e=>{e.preventDefault();void save();}}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="description-heading" className="font-semibold text-lg">{original?"Edit description":"Add description"}</h2>
        <button type="button" disabled={busy} onClick={close} aria-label="Close description" className="p-2 rounded-lg hover:bg-[var(--surface-muted)]"><X size={18}/></button>
      </div>
      <p className="text-sm break-all">{item.name}</p>
      <textarea autoFocus aria-label="Description" className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm resize-y" rows={5} maxLength={1000} placeholder="What would you like to remember?" value={text} disabled={busy} onChange={e=>setText(e.target.value)}/>
      <div className="flex justify-between gap-2 text-xs text-[var(--ink-muted)]"><span>Only you can see this description</span><span className="tabular-nums">{text.length}/1000</span></div>
      {error&&<p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      <div className="flex items-center justify-end gap-4 text-sm">
        {original&&text&&<button type="button" disabled={busy} className="mr-auto text-[var(--danger)]" onClick={()=>setText("")}>Clear</button>}
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button disabled={busy||original===text.trim()} className="rounded-lg px-4 py-2 bg-[var(--accent)] text-white disabled:opacity-50">{busy?"Saving…":!text.trim()&&original?"Remove description":"Save"}</button>
      </div>
    </form>
  </dialog>;
}
