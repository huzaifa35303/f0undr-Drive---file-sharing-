import { useState } from "react";
import type {DriveFile} from "@/lib/format";
import {formatBytes} from "@/lib/format";

export function OfflinePack({files}:{files:DriveFile[]}) {
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const size=files.reduce((n,f)=>n+Number(f.size_bytes),0);
  if(!files.length)return null;
  async function save(){
    if(busy||!confirm("Download a ZIP to this device? Offline copies remain after sign-out. Only save them on a trusted device."))return;
    setBusy(true);
    try{
      const {zipSync}=await import("fflate");
      const contents:Record<string,Uint8Array>={};
      let total=0;
      for(const [i,file] of files.entries()){
        setStatus("Preparing "+(i+1)+" of "+files.length);
        const response=await fetch("/api/files/"+encodeURIComponent(file.id)+"/content?download=1",{cache:"no-store"});
        if(!response.ok)throw Error();
        const bytes=new Uint8Array(await response.arrayBuffer());
        total+=bytes.length;
        if(total>33554432||bytes.length!==Number(file.size_bytes))throw Error();
        contents[String(i+1).padStart(3,"0")+"-"+file.name.replace(/[\\/:*?"<>|]/g,"_")]=bytes;
      }
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(contents,{level:0}))],{type:"application/zip"}));
      link.download="Drive-offline.zip";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      setStatus("Download requested. Check your Downloads folder.");
    }catch{setStatus("Could not prepare this selection. Refresh and try again.")}
    finally{setBusy(false)}
  }
  return <div className="text-sm">
    {size>33554432||files.length>100?<p>For an offline ZIP, select up to 100 files totaling 32 MB.</p>:
      <button type="button" disabled={busy} className="underline" onClick={save}>Save offline ZIP · {formatBytes(size)}</button>}
    <span role="status" className="ml-2">{status}</span>
  </div>;
}
