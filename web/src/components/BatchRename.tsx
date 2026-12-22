import {useState} from "react";
import type {DriveFile,DriveFolder} from "@/lib/format";

type Item = DriveFile | DriveFolder;
export function BatchRename({selected,apply}:{selected:Item[];apply:(plan:{item:Item;name:string}[])=>void}) {
  const [prefix,setPrefix] = useState("");
  const [replace,setReplace] = useState(false);
  if(selected.length<2)return null;
  const plan=selected.map((item,index)=>{
    const dot=item.name.lastIndexOf(".");
    const extension="mime_type" in item&&dot>0 ? item.name.slice(dot) : "";
    return {item,name:prefix.trim()+" "+(replace?String(index+1).padStart(2,"0")+extension:item.name)};
  });
  const invalid=!prefix.trim() || plan.some(p=>p.name.length>220||/[\\/:*?"<>|]/.test(p.name)) || new Set(plan.map(p=>p.name.toLowerCase())).size!==plan.length;
  return <details className="rounded-lg border border-[var(--line)] p-3">
    <summary className="cursor-pointer">Rename {selected.length} items</summary>
    <input value={prefix} className="my-3 w-full rounded border border-[var(--line)] bg-[var(--bg)] p-2" aria-label="Name prefix" placeholder="Name prefix" onChange={e=>setPrefix(e.target.value)}/>
    <label><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/> Replace names with a numbered series</label>
    <ul className="my-3 max-h-40 overflow-y-auto text-xs">{plan.map(({item,name})=><li key={item.id} className="break-all py-1">{item.name} → {name}</li>)}</ul>
    <button className="rounded border border-[var(--line)] px-3 py-2 disabled:opacity-50" disabled={invalid} onClick={()=>apply(plan)}>Apply names</button>
  </details>;
}
