import { useState } from "react";
import {formatBytes} from "@/lib/format";

type Copy={id:string;name:string;size_bytes:number;created_at:string;folder:string|null;sha256:string};

export function Duplicates({refresh}:{refresh:()=>void}){
  const [rows,setRows]=useState<Copy[]>();
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);

  async function scan(){
    setBusy(true);
    setStatus("");
    try{
      const response=await fetch("/api/tools",{method:"POST",body:JSON.stringify({action:"duplicates"})});
      if(!response.ok)throw Error();
      const found:Copy[]=await response.json();
      setRows(found);
      if(!found.length)setStatus("No matches among files with checksums.");
    }catch{setStatus("Could not check duplicates. Try again.")}
    finally{setBusy(false)}
  }
  async function trash(row:Copy){
    if(!confirm("Move "+row.name+" to Trash? Shared links to this copy may stop working."))return;
    setBusy(true);
    try{
      const result=await fetch("/api/items/file/"+encodeURIComponent(row.id),{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({trashed:true})
      });
      if(!result.ok)throw Error();
      refresh();
      await scan();
    }catch{setStatus("Unable to move this file to Trash.")}
    finally{setBusy(false)}
  }
  const groups=new Map<string,Copy[]>();
  for(const row of rows||[]){
    const key=row.sha256+":"+row.size_bytes;
    groups.set(key,[...(groups.get(key)||[]),row]);
  }
  return <details className="rounded-lg border border-[var(--line)] p-3">
    <summary className="cursor-pointer font-medium">Find duplicate files</summary>
    <p className="my-2">Compare stored checksums and file sizes. Review the contents before removing a copy. Files without checksums are skipped.</p>
    <button disabled={busy} onClick={scan} className="underline">{busy?"Checking…":"Scan my files"}</button>
    <p role="status">{status}</p>
    {[...groups].map(([key,group])=>group.length>1&&<div className="mt-4 space-y-2" key={key}>
      <strong>{group.length} matches · {formatBytes(group[0].size_bytes)} each</strong>
      {group.map(row=><div className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-2" key={row.id}>
        <a className="break-all underline" href={"/api/files/"+row.id+"/content?download=1"}>{row.folder||"My Drive"} / {row.name} · {new Date(row.created_at).toLocaleDateString()}</a>
        <button disabled={busy} className="text-[var(--danger)]" onClick={()=>trash(row)}>Move to Trash</button>
      </div>)}
    </div>)}
    {rows?.length===200&&<p>Showing the first 200 matching files.</p>}
  </details>;
}
