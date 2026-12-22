"use client";
import React,{useState,useEffect} from "react";
import {DriveFile,DriveFolder,formatBytes} from "@/lib/format";
import {TeamSpace} from "./TeamSpace";
import {Ownership} from "./Ownership";
import {Duplicates} from "./Duplicates";
import {OfflinePack} from "./OfflinePack";
import {BatchRename} from "./BatchRename";
import {Vault} from "./Vault";
export async function send(body:object,url="/api/tools",method="POST"){
 const res=await fetch(url,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await res.json();
 if(!res.ok)throw Error(data.error||"Request failed.");
 return data;
}
type Item=DriveFile|DriveFolder;
type Entry={id:string;name:string;kind:string};
type Summary={frequent:Entry[];pinned:Entry[];recent:Entry[];folders:Entry[];cleanup:boolean;links:{id:string;name:string;token:string;views:number;download_count:number;expires_at:string;last_access:string}[];requests:{name:string;token:string;expires:number}[]};
const kind=(item:Item)=>"mime_type" in item?"file":"folder";
const control="rounded-lg border border-[var(--line)] px-3 py-2 bg-[var(--surface)] max-w-full";
const initial={type:"",after:"",before:"",size:"",owner:"",tag:""};
export function useLibrary(user:string,rawFiles:DriveFile[],rawFolders:DriveFolder[],view:string,refresh:()=>void,open:(id:string)=>void,notice:(s:string,error?:boolean)=>void,enabled:boolean,home:boolean){
 const [filters,setFilters]=useState(initial),[panel,setPanel]=useState(""),[picked,setPicked]=useState<string[]>([]);
 const [summary,setSummary]=useState<Summary>(),[thread,setThread]=useState<{id:string;name:string;message:string;created:string}[]>([]);
 const [busy,setBusy]=useState(false),[widgets,setWidgets]=useState("pins"),[width,setWidth]=useState(256);
 const [target,setTarget]=useState(""),[recipient,setRecipient]=useState(""),[role,setRole]=useState("viewer");
 const key="library-"+user;
 const reload=()=>send({action:"overview"}).then(setSummary).catch(e=>notice(String(e),true));
 useEffect(()=>{setWidgets(localStorage.getItem(key)||"pins");setWidth(Number(localStorage.getItem(key+"-width"))||256);},[user]);
 useEffect(()=>{setPanel("");setPicked([]);setFilters(initial);setThread([])},[view]);
 useEffect(()=>{if(home||panel==="Dashboard"||panel==="Actions")void reload()},[home,panel,rawFiles]);
 function match(item:Item){
   const f=filters,day=item.updated_at.slice(0,10);
   return (!f.type||(f.type==="folder"?kind(item)==="folder":"mime_type" in item&&item.mime_type.includes(f.type)))&&
     (!f.size||"size_bytes" in item&&item.size_bytes>=Number(f.size)*1048576)&&
     (!f.after||day>=f.after)&&(!f.before||day<=f.before)&&
     (!f.owner||(item.owner_id===user?"me":item.shared_by_email||item.shared_by_name||"").toLowerCase().includes(f.owner.toLowerCase()))&&
     (!f.tag||item.tags?.toLowerCase().includes(f.tag.toLowerCase()));
 }
 const files=rawFiles.filter(match),folders=rawFolders.filter(match),items=[...folders,...files];
 const chosen=items.filter(f=>picked.includes(f.id)),first=chosen[0];
 const patch=(f:Item,body:object)=>send(body,"/api/items/"+kind(f)+"/"+f.id,"PATCH");
 const download=(id:string)=>{const a=document.createElement("a");a.href="/api/files/"+id+"/content?download=1";a.download="";a.click()};
 async function run(task:()=>Promise<unknown>){
   if(busy)return;
   setBusy(true);
   try{await task();notice("Saved");setPicked([]);setPanel("")}
   catch(e){notice(String(e),true)}
   finally{refresh();void reload();setBusy(false)}
 }
 function move(list:Item[],id:string){
   if(!list.length||list.some(f=>f.id===id)||!confirm("Move "+list.length+" items? People with folder access may see the moved files."))return;
   void run(async()=>{for(const f of list)await patch(f,{targetFolderId:id||null})});
 }
 function trash(){if(chosen.length&&confirm("Move "+chosen.length+" items to Trash?"))void run(async()=>{for(const f of chosen)await patch(f,{trashed:true})})}
 useEffect(()=>{
   function press(e:KeyboardEvent){
     if(!enabled||busy||e.repeat||document.querySelector("dialog[open],[role=dialog]")||(e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]"))return;
     if(e.key==="/"&&!e.ctrlKey&&!e.metaKey){e.preventDefault();document.getElementById("drive-search")?.focus()}
     if(e.key==="Escape"){setPanel("");setPicked([])}
     if(e.key==="Delete")trash();
     if(e.key==="F2"&&chosen.length===1){const name=prompt("Rename",first.name);if(name?.trim())void run(()=>patch(first,{name}))}
     if((e.ctrlKey||e.metaKey)&&e.key==="a"){e.preventDefault();setPanel("Actions");setPicked(items.map(f=>f.id))}
   }
   window.addEventListener("keydown",press);return()=>window.removeEventListener("keydown",press)
 });
 function attrs(f:Item){
   if(!enabled)return {};
   return {"data-picked":picked.includes(f.id)?"yes":"no",draggable:true,onDragStart:(e:React.DragEvent)=>{e.dataTransfer.setData("application/x-drive",f.id);e.dataTransfer.effectAllowed="move"},
     onDragOver:(e:React.DragEvent)=>{if(e.dataTransfer.types.includes("application/x-drive")){e.preventDefault();e.stopPropagation()}},
     onDrop:(e:React.DragEvent)=>{const id=e.dataTransfer.getData("application/x-drive");if(!id)return;e.preventDefault();e.stopPropagation();if(kind(f)==="folder")move(picked.includes(id)?chosen:items.filter(r=>r.id===id),f.id)},
     onContextMenu:(e:React.MouseEvent)=>{e.preventDefault();setThread([]);setPicked([f.id]);setPanel("Actions");document.getElementById("drive-library")?.scrollIntoView({block:"start"})}};
 }
 function select(f:Item){
   return enabled&&<div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] min-w-0">
     {panel==="Actions"&&<input aria-label={"Select "+f.name} type="checkbox" checked={picked.includes(f.id)} onChange={()=>{setThread([]);setPicked(p=>p.includes(f.id)?p.filter(id=>id!==f.id):[...p,f.id])}}/>}
     {f.tags&&<span className="truncate">{f.tags}</span>}
     {"parent_id" in f&&f.cover&&<img alt="" className="w-12 h-9 object-cover rounded-lg" src={"/api/files/"+f.cover+"/content"}/>}
   </div>
 }
 async function discuss(text=""){
   try{setThread(await send({action:"discussion",type:kind(first),id:first.id,text}))}catch(e){notice(String(e),true)}
 }
 const [reading,setReading]=useState(false);
 const discussionId=reading&&panel==="Actions"&&chosen.length===1?first.id:"";
 useEffect(()=>{
   if(!discussionId)return;
   let active=true;
   const timer=setInterval(async()=>{
     if(document.hidden)return;
     try{
       const rows=await send({action:"discussion",type:kind(first),id:discussionId});
       if(active)setThread(rows);
     }catch{if(active)setThread([])}
   },5000);
   return()=>{active=false;clearInterval(timer)};
 },[discussionId]);
 useEffect(()=>{setThread([]);setReading(false)},[picked]);
 const toolbar=<section id="drive-library" className="mb-4 space-y-3 text-sm">
  <div className="flex gap-2 flex-wrap">{["Actions","Filters","Dashboard","Vault"].map(t=><button className={control+" aria-pressed:bg-[var(--accent-soft)]"} aria-pressed={panel===t} key={t} onClick={()=>{setPanel(panel===t?"":t);if(panel==="Filters")setFilters(initial);setPicked([]);setThread([])}}>{t}</button>)}</div>
  {home&&summary&&widgets!=="none"&&<div className="flex flex-wrap gap-3 items-center">
   <strong>{widgets==="pins"?"Quick access":widgets==="frequent"?"Frequently opened":"Recent files"}</strong>
   {(widgets==="pins"?summary.pinned:widgets==="frequent"?summary.frequent:summary.recent).map(f=><button key={f.id} className="truncate max-w-44 underline" onClick={()=>f.kind==="folder"?open(f.id):window.open("/api/files/"+f.id+"/content","_blank","noopener")}>{f.name}</button>)}
   {widgets==="frequent"&&!summary.frequent.length&&<span>Preview files to see them here.</span>}
   {widgets==="pins"&&!summary.pinned.length&&<span className="text-xs text-[var(--ink-muted)]">Star files or folders to pin them here</span>}
  </div>}
  {panel==="Filters"&&<div className="flex flex-wrap gap-2 items-end">
    {Object.keys(filters).map(k=><label key={k} className="grid gap-1 text-xs">{({type:"MIME type or folder",size:"Min MB",after:"From",before:"Through",tag:"Tag",owner:"Owner or me"} as Record<string,string>)[k]}
    <input className={control+" w-36"} type={k==="size"?"number":["after","before"].includes(k)?"date":"text"} min={k==="size"?0:undefined} value={filters[k as keyof typeof filters]} onChange={e=>setFilters({...filters,[k]:e.target.value})}/></label>)}
    <button onClick={()=>setFilters(initial)}>Reset</button><span>{items.length} results in this view</span>
  </div>}
  {panel==="Actions"&&<fieldset disabled={busy} className="rounded-xl bg-[var(--surface)] p-4 space-y-3 border border-[var(--line)]">
   <div className="flex flex-wrap gap-3"><strong>{chosen.length===1?first.name:chosen.length+" selected"}</strong>
   <button onClick={()=>{setPicked(items.map(f=>f.id));setThread([])}}>Select all</button><button onClick={()=>setPicked([])}>Clear</button></div>
   {chosen.every(f=>f.owner_id===user)&&<BatchRename selected={chosen} apply={plan=>run(async()=>{
     let done=0;
     for(const {item,name} of plan){
       try{await patch(item,{name});done++}
       catch{throw Error("Renamed "+done+" of "+plan.length+". Stopped at "+item.name+". Review the remaining names.")}
     }
   })}/>}
   {chosen.length===1&&first.owner_id===user&&"parent_id" in first&&<label>Folder icon <select className={control} value={first.icon||"folder"} onChange={e=>{const text=e.target.value;void run(()=>send({action:"icon",type:"folder",id:first.id,text}))}}>
     {["folder","team","project","docs","photos","favorite"].map(symbol=><option key={symbol} value={symbol}>{symbol}</option>)}
   </select></label>}
   <OfflinePack files={chosen.filter((item):item is DriveFile=>"mime_type" in item && item.owner_id===user)}/>
   {chosen.length>0&&<>
   <div className="flex flex-wrap gap-3 items-center">
    <button onClick={()=>run(async()=>{for(const f of chosen)await patch(f,{isStarred:!first.is_starred})})}>{first.is_starred?"Unpin":"Pin"}</button>
    <button disabled={!chosen.some(f=>kind(f)==="file")} onClick={()=>chosen.filter(f=>kind(f)==="file").forEach(f=>download(f.id))}>Download files</button>
    <select aria-label="Destination" className={control} value={target} onChange={e=>setTarget(e.target.value)}><option value="">My Drive</option>{summary?.folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
    <button onClick={()=>move(chosen,target)}>Move</button>
    <button onClick={()=>{const text=prompt("Tags, separated by commas",first.tags||"");if(text!==null)void run(async()=>{for(const f of chosen)await send({action:"tags",type:kind(f),id:f.id,text})})}}>Edit tags</button>
    <button className="text-[var(--danger)]" onClick={trash}>Move to Trash</button>
   </div>
   <form className="flex flex-wrap gap-3 items-center" onSubmit={e=>{e.preventDefault();void run(async()=>{for(const f of chosen)await send({mode:"user",email:recipient,permission:role,resourceType:kind(f),resourceId:f.id},"/api/shares")})}}>
    <input required className={control} type="email" placeholder="Teammate email" value={recipient} onChange={e=>setRecipient(e.target.value)}/>
    <select className={control} value={role} onChange={e=>setRole(e.target.value)}><option value="viewer">Viewer</option><option value="editor">Editor</option></select>
    <button>Share selected</button>
    {chosen.length===1&&first.owner_id===user&&"folder_id" in first&&!first.folder_id&&<button type="button" disabled={!recipient.trim()} className="underline" onClick={()=>{
      if(confirm("Offer ownership of "+first.name+" to "+recipient+" for 24 hours? You will lose access if they accept. Review or cancel in Dashboard."))void run(()=>send({action:"offer",id:first.id,email:recipient}));
    }}>Offer ownership</button>}
   </form>
   {chosen.length===1&&<div className="space-y-2">
    {"parent_id" in first&&<button className={control} onClick={()=>run(async()=>{const r=await send({action:"request",type:"folder",id:first.id});prompt("Copy this single-use upload link. Expires in 24 hours.",location.origin+"/request#"+r.token)})}>Request a file</button>}
    {"folder_id" in first&&first.folder_id&&first.mime_type.startsWith("image/")&&<button className={control} onClick={()=>run(()=>send({action:"cover",type:"folder",id:first.folder_id,text:first.id}))}>Set as folder cover</button>}
    {"parent_id" in first&&first.cover&&<button onClick={()=>run(()=>send({action:"cover",type:"folder",id:first.id,text:""}))}>Remove cover</button>}
    <details onToggle={e=>{setReading(e.currentTarget.open);if(e.currentTarget.open)void discuss()}} key={first.id}><summary className="cursor-pointer">Discussion</summary>
    <div className="max-h-52 overflow-auto">{thread.map(m=><p key={m.id} className="py-2 break-words"><strong>{m.name}</strong> · {new Date(m.created).toLocaleString()}<br/>{m.message}</p>)}</div>
    <form onSubmit={e=>{e.preventDefault();void discuss(String(new FormData(e.currentTarget).get("message")));e.currentTarget.reset()}}><input required maxLength={2000} className={control+" w-full"} name="message" placeholder="Comment or mention @name@example.com"/><button className="p-2">Post</button><button type="button" onClick={()=>discuss()}>Refresh</button></form></details>
   </div>}
   </>}
  </fieldset>}
  {panel==="Dashboard"&&summary&&<div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
   <label>Home widget <select className={control} value={widgets} onChange={e=>{setWidgets(e.target.value);localStorage.setItem(key,e.target.value)}}><option value="pins">Quick access</option><option value="recent">Recent files</option><option value="frequent">Frequently opened</option><option value="none">Hidden</option></select></label>
   <label className="hidden lg:block">Sidebar width <input type="range" min="208" max="360" value={width} onChange={e=>{setWidth(Number(e.target.value));localStorage.setItem(key+"-width",e.target.value)}}/> {width}px</label>
   <TeamSpace refresh={refresh}/>
   <Ownership refresh={refresh}/>
   <Duplicates refresh={refresh}/>
   <p>Ctrl+K quick actions · Ctrl+A select all · F2 rename · Delete move to Trash · / search · Esc close</p>
   <label className="block"><input type="checkbox" checked={summary.cleanup} onChange={e=>{const enabled=e.target.checked;if(!enabled||confirm("Permanently remove items trashed over 30 days ago when you open Drive?"))void run(()=>send({action:"cleanup",enabled}))}}/> Clean Trash after 30 days on Drive visits</label>
   <h3 className="font-semibold">Upload requests</h3>
   {summary.requests.map(r=><div key={r.token}>{r.name} · {new Date(Number(r.expires)).toLocaleString()} <button onClick={()=>navigator.clipboard.writeText(location.origin+"/request#"+r.token)}>Copy link</button> <button onClick={()=>run(()=>send({action:"revoke",id:r.token}))}>Revoke</button></div>)}
   <h3 className="font-semibold">Shared link activity</h3>
   {summary.links.map(l=><p key={l.token}>{l.name} · {l.views} views · {l.download_count} downloads · Last access {l.last_access||"—"} · Expires {l.expires_at||"never"} <button className="underline" onClick={()=>navigator.clipboard.writeText(location.origin+"/s/"+l.token).then(()=>notice("Link copied")).catch(()=>notice("Clipboard unavailable",true))}>Copy</button> <button disabled={busy} className="underline" onClick={()=>{if(confirm("Revoke access through this link?"))void run(async()=>{const response=await fetch("/api/shares?linkId="+encodeURIComponent(l.id),{method:"DELETE"});if(!response.ok)throw Error("Could not revoke link")})}}>Revoke</button></p>)}
  </div>}
  {panel==="Vault"&&<Vault/>}
 </section>;
 return {toolbar,files,folders,select,attrs,width};
}
