"use client";
import {useEffect,useState} from "react";
import {RefreshCw,ShieldCheck} from "lucide-react";

export type Proof={id:string;answer:string};
export function HumanCheck({purpose,onChange}:{purpose:"auth"|"account-delete"|"password-reset";onChange:(value:Proof|null)=>void}){
  const [question,setQuestion]=useState<{id:string;question:string}>();
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setQuestion(undefined);onChange(null);setError("");
    fetch("/api/auth/challenge?purpose="+purpose,{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])})
      .then(async r=>{const data=await r.json();if(!r.ok)throw Error(data.error);if(!controller.signal.aborted)setQuestion(data)})
      .catch(()=>{if(!controller.signal.aborted)setError("Could not load the check. Refresh to retry.")});
    return ()=>controller.abort();
  },[revision,purpose,onChange]);
  return <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-sm">
    <div className="flex items-center gap-2 font-medium"><ShieldCheck size={17} className="text-[var(--accent)]"/>Verify you’re human
      <button type="button" aria-label="Refresh verification question" className="ml-auto p-1" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={15}/></button>
    </div>
    {question?<label className="mt-2 flex flex-wrap items-center gap-2">What is {question.question}?
      <input key={question.id} required inputMode="numeric" autoComplete="off" maxLength={3} pattern="[0-9]+" placeholder="Answer" className="ml-auto w-24 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] placeholder:text-[var(--ink-muted)] px-3 py-2" onChange={e=>onChange(e.target.value?{id:question.id,answer:e.target.value}:null)}/>
    </label>:<div role="status" className="mt-2 text-xs">{error||"Preparing verification…"}</div>}
  </div>
}
