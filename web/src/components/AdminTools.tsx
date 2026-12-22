"use client";
import {useEffect,useState} from "react";
import {Support} from "./Support";
import {send} from "./Library";
import {formatBytes} from "@/lib/format";
type User={used_bytes:number;email:string;id:string;epoch:number;access_state:string;storage_quota_bytes:number};
export function AdminTools({users,me,reload}:{users:User[];me:string;reload:()=>void}){
 const [rows,setRows]=useState<{day:string;bytes:number}[]>([]);
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{send({action:"trends"}).then(setRows).catch(()=>setMessage("Analytics unavailable."))},[]);
 const capacity=users.reduce((a,u)=>a+Number(u.storage_quota_bytes),0);
 const field="rounded-lg border border-[var(--line)] p-2 bg-[var(--bg)]";
 async function submit(form:HTMLFormElement,block:boolean){
   const data=new FormData(form),id=String(data.get("id")),reason=String(data.get("reason")),days=Number(data.get("days"));
   if(!confirm((block?"Suspend ":"Send announcement to ")+(id==="all"?"all users":users.find(u=>u.id===id)?.email)+"?"))return;
   setBusy(true);
   try{
    if(block)await send({action:"review",state:"blocked",reason,id,epoch:users.find(u=>u.id===id)?.epoch,days:days||undefined},"/api/security");
    else await send({action:"announce",to:id,text:reason});
    setMessage(block?"Suspension saved. Unlock in Account security.":"Announcement sent.");form.reset();reload();
   }catch(e){setMessage(String(e))}finally{setBusy(false)}
 }
 return <section className="grid gap-4 md:grid-cols-2 text-sm">
  <article className="md:col-span-2 rounded-xl bg-[var(--surface)] p-5 space-y-2">
   <div className="flex flex-wrap justify-between gap-3"><strong>Capacity alerts</strong><a href="/status" target="_blank" rel="noopener" className="underline">Service status</a></div>
   {users.filter(u=>u.used_bytes>=u.storage_quota_bytes*0.9).map(u=><p key={u.id} className="break-all text-[var(--warning)]">{u.email} · {formatBytes(u.used_bytes)} of {formatBytes(u.storage_quota_bytes)} · {u.used_bytes>u.storage_quota_bytes?"Over quota":"Near quota"}</p>)}
   {users.every(u=>u.used_bytes<u.storage_quota_bytes*0.9)&&<p>No accounts at 90% of quota or higher.</p>}
   <h2 className="font-semibold">Storage trends · snapshots on dashboard visits</h2>
   <p>{formatBytes(capacity)} allocated · {formatBytes(Math.max(0,capacity-Number(rows[0]?.bytes||0)))} of allocated quotas remaining</p>
   {rows.map(r=><div key={r.day} className="flex gap-3 items-center">{r.day}<progress className="flex-1 min-w-0" value={Number(r.bytes)} max={Math.max(1,capacity,Number(r.bytes))}/>{formatBytes(Number(r.bytes))}</div>)}
  </article>
  <Support admin/>
  {[false,true].map(block=><form key={String(block)} className="grid gap-3 rounded-xl bg-[var(--surface)] p-5" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget,block)}}>
   <h2 className="font-semibold">{block?"Suspend account":"Announcement"}</h2>
   <select name="id" required className={field}>{!block&&<option value="all">Everyone</option>}{users.filter(u=>!block||u.id!==me&&u.access_state==="active").map(u=><option key={u.id} value={u.id}>{u.email}</option>)}</select>
   {block&&<input name="days" type="number" min="1" max="3650" placeholder="Days · blank for indefinite" className={field}/>}
   <textarea className={field} required maxLength={1000} name="reason" placeholder={block?"Reason visible to the user":"Message"}/>
   <button disabled={busy} className={field}>{block?"Suspend":"Send"}</button>
  </form>)}
  <p role="status">{message}</p>
 </section>
}
