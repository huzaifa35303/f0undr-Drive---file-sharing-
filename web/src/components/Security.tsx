"use client";
import {useEffect,useState} from "react";

const input="block w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2";
const button="rounded-lg bg-[var(--accent)] text-white px-3 py-2 disabled:opacity-50";
async function submit(body:object){
  const res=await fetch("/api/security",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw Error(data.error);
  return data.message;
}

export function ReviewForm({target,ticket,done}:{target?:{id:string;epoch:number};ticket?:string;done:()=>void}){
  const [reason,setReason]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function save(state:string){
    setBusy(true);
    try{
      const result=await submit(target?{action:"review",id:target.id,epoch:target.epoch,state,reason}:{action:"appeal",ticket,reason});
      setMessage(result);
      if(target)done();
    }catch(e){setMessage(String(e));setBusy(false);}
  }
  return <div className="space-y-3 text-sm">
    <label className="block">{target?"Decision reason for the user":"Why should the admin restore access? Never include your password or key."}
      <textarea className={input} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/>
    </label>
    <button type="button" className={button} disabled={busy||!reason.trim()} onClick={()=>save("active")}>{target?"Unlock account":"Request review"}</button>
    {target?<button type="button" className="ml-4 text-[var(--danger)] disabled:opacity-50" disabled={busy||!reason.trim()} onClick={()=>save("blocked")}>Block account</button>:<button type="button" className="ml-4 underline" onClick={done}>Back to sign in</button>}
    <p role="status">{message}</p>
  </div>;
}

type Summary={nextChange:number;devices:{id:string;here:number;created_at:string;device:string}[];events:{id:string;created_at:string;message:string}[]};
export function Security(){
  const [data,setData]=useState<Summary>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    fetch("/api/security",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(setData).catch(()=>setMessage("Sign in again to load devices."));
  },[refresh]);
  async function run(body:{action:string;id?:string}){
    setBusy(true);
    try{
      setMessage(await submit(body));
      if(body.action==="change")location.reload();
      else setRefresh(n=>n+1);
    }catch(e){setMessage(String(e));}
    finally{setBusy(false);}
  }
  return <section className="rounded-xl border border-[var(--line)] p-4 text-sm space-y-3">
    <h2 className="font-semibold">Account key & devices</h2>
    {message&&<p role="status">{message}</p>}
    {data&&<>
      <p>Every sign-in requires your key. Three incorrect attempts lock the account for admin review.</p>
      {Date.now()<data.nextChange?<p>Next key change available {new Date(data.nextChange).toLocaleString()}</p>:
        <details><summary className="cursor-pointer">Change key</summary>
        <form className="space-y-2 mt-2" onSubmit={e=>{e.preventDefault();void run({action:"change",...Object.fromEntries(new FormData(e.currentTarget))})}}>
          {["old","key","confirmKey"].map((name,i)=><label className="block" key={name}>{["Current key","New key","Confirm new key"][i]}<input className={input} name={name} type="password" autoComplete={i?"new-password":"off"} required minLength={i?12:1} maxLength={128}/></label>)}
          <p>Changing your key signs out all devices. You can change it again in seven days.</p>
          <button disabled={busy} className={button}>Change key and sign out</button>
        </form></details>}
      <details><summary className="cursor-pointer">Signed-in devices ({data.devices.length})</summary>
        {data.devices.map(d=><div key={d.id} className="py-2 text-xs break-words">{d.device} · {new Date(d.created_at).toLocaleString()} {d.here?"· This device":<button disabled={busy} className="underline" onClick={()=>run({action:"revoke",id:d.id})}>Sign out</button>}</div>)}
      </details>
      <details><summary className="cursor-pointer">Sign-in history</summary>
        {data.events.map(e=><p key={e.id} className="py-2 text-xs break-words">{new Date(e.created_at).toLocaleString()} · {e.message}</p>)}
      </details>
    </>}
  </section>;
}
