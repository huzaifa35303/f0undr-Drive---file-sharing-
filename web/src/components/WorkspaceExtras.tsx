"use client";
import {useState,useEffect,useRef} from "react";
import {Bell,History,Palette} from "lucide-react";
import {DriveFile,DriveFolder,formatBytes} from "@/lib/format";

export function Theme(){
  const [theme,setTheme]=useState("system");
  useEffect(()=>setTheme(localStorage.getItem("drive-theme")||"system"),[]);
  return <label className="flex items-center justify-between gap-2 text-sm">Appearance
    <select className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2" value={theme} onChange={e=>{
      setTheme(e.target.value);
      document.documentElement.dataset.theme=e.target.value;
      localStorage.setItem("drive-theme",e.target.value);
    }}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option><option value="oled">OLED black</option></select>
  </label>;
}

export type Notice={id:string;message:string;created_at:string};
export function Notifications({events,userId}:{events:Notice[];userId:string}){
  const ref=useRef<HTMLDialogElement>(null);
  const key="drive-read-"+userId;
  const [read,setRead]=useState("");
  useEffect(()=>setRead(localStorage.getItem(key)||""),[key]);
  return <>
    <button className="relative rounded-lg p-2 hover:bg-[var(--surface-muted)]" aria-label="Notifications" onClick={()=>ref.current?.showModal()}>
      <Bell size={18}/>{events.length>0&&events[0].id!==read&&<span className="absolute top-1 right-1 size-2 rounded-full bg-[var(--accent)]"/>}
    </button>
    <dialog ref={ref} className="m-auto max-h-[80dvh] w-[min(92vw,420px)] p-5 rounded-2xl bg-[var(--surface)] text-[var(--ink)] backdrop:bg-black/40 text-sm" aria-label="Notifications">
      <div className="flex items-center justify-between mb-4"><h2 className="font-semibold text-lg">Notifications</h2><button onClick={()=>ref.current?.close()}>Close</button></div>
      {events.length?<button className="text-[var(--accent)] mb-3" onClick={()=>{setRead(events[0].id);localStorage.setItem(key,events[0].id)}}>Mark all as read</button>:<p>No notifications yet</p>}
      {events.map(n=><article key={n.id} className="border-t border-[var(--line)] py-3 break-words">
        <p>{n.message}</p><time className="text-xs text-[var(--ink-muted)]">{new Date(n.created_at).toLocaleString()}</time>
      </article>)}
    </dialog>
  </>;
}

const colors:Record<string,string>={blue:"#3685ee",teal:"#139e8a",amber:"#d98a14",rose:"#e14c76",purple:"#9861df"};
export function LabelDot({color}:{color?:string|null}){
  return color&&colors[color]?<span title={color} aria-label={color} role="img" className="inline-block size-2.5 mr-2 rounded-full" style={{background:colors[color]}}/>:null;
}

export function FileOptions({files,folders,refresh,restore}:{files:DriveFile[];folders:DriveFolder[];refresh:()=>void;restore:(f:File)=>void}){
  const [tab,setTab]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [filter,setFilter]=useState("");
  const owned=[...folders,...files].filter(f=>f.access_role==="owner");
  const groups=new Map<string,DriveFile[]>();
  for(const file of files){
    if(file.access_role!=="owner")continue;
    if(!groups.has(file.name))groups.set(file.name,[]);
    groups.get(file.name)!.push(file);
  }
  const versions=Array.from(groups.values()).filter(group=>group.length>1);
  async function label(id:string,type:string,color:string){
    setBusy(true);
    try{
      const res=await fetch("/api/color",{method:"POST",body:JSON.stringify({id,type,color})});
      if(!res.ok)throw Error();
      refresh();setStatus("Color saved");
    }catch{setStatus("Could not save color.");}
    finally{setBusy(false);}
  }
  async function recover(file:DriveFile){
    setBusy(true);setStatus("Preparing a copy…");
    try{
      const response=await fetch("/api/files/"+file.id+"/content");
      if(!response.ok)throw Error();
      const blob=await response.blob();
      if(blob.size!==Number(file.size_bytes))throw Error();
      restore(new File([blob],file.name,{type:file.mime_type}));
      setStatus("Copy queued. Check transfers for progress.");
    }catch{setStatus("Could not restore this version. Try downloading it instead.");}
    finally{setBusy(false);}
  }
  if(!owned.length)return null;
  return <section className="mb-4 space-y-3 text-sm">
    <div className="flex gap-4 flex-wrap text-[var(--accent)] font-medium">
      {["Colors","Version history"].map((t,i)=><button className="inline-flex items-center gap-2" key={t} aria-expanded={tab===t} onClick={()=>{setTab(t===tab?"":t);setStatus("");setFilter("")}}>{i?<History size={16}/>:<Palette size={16}/>}{t}</button>)}
    </div>
    {tab&&<div className="rounded-xl border border-[var(--line)] p-4 bg-[var(--surface)] max-h-80 overflow-y-auto space-y-3">
      {status&&<p role="status">{status}</p>}
      {tab==="Colors"?<>
        <input className="bg-[var(--bg)] p-2 rounded-lg w-full" aria-label="Filter items" placeholder="Find a file or folder" value={filter} onChange={e=>setFilter(e.target.value)}/>
        {owned.filter(f=>f.name.toLowerCase().includes(filter.toLowerCase())).map(f=><label className="flex items-center justify-between gap-2" key={f.id}>
          <span className="truncate"><LabelDot color={f.color}/>{f.name}</span>
          <select disabled={busy} className="bg-[var(--surface)] border border-[var(--line)] rounded-lg p-2 capitalize" value={f.color||""} onChange={e=>label(f.id,"mime_type" in f?"file":"folder",e.target.value)}>
            <option value="">No color</option>{Object.keys(colors).map(c=><option key={c} value={c}>{c}</option>)}
          </select>
        </label>)}
      </>:<>
        <p>Uploads with the same name in this folder appear together. Restoring creates another copy and uses storage. Renaming or moving separates versions.</p>
        {!versions.length&&<p>No earlier uploads in this folder.</p>}
        {versions.map(group=><details key={group[0].name}><summary className="cursor-pointer break-words">{group[0].name} · {group.length} uploads</summary>
          {group.sort((a,b)=>b.created_at.localeCompare(a.created_at)).map((f,i)=><div key={f.id} className="flex flex-wrap items-center gap-3 py-2 text-xs">
            <span>{i===0?"Latest · ":""}{new Date(f.created_at).toLocaleString()} · {formatBytes(Number(f.size_bytes))}</span>
            <a className="underline" href={"/api/files/"+f.id+"/content?download=1"} download={f.name}>Download</a>
            {i>0&&<button disabled={busy} className="text-[var(--accent)]" onClick={()=>recover(f)}>Restore as copy</button>}
          </div>)}
        </details>)}
      </>}
    </div>}
  </section>;
}
