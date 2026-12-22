import {useEffect,useState} from "react";
import {formatBytes} from "@/lib/format";

type Row={category:string;bytes:number;count:number};
export function UsageBreakdown(){
  const [rows,setRows]=useState<Row[]>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/tools",{method:"POST",body:JSON.stringify({action:"usage"}),signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error();
        setRows(await response.json());
      }).catch(()=>{if(!controller.signal.aborted)setError(true)});
    return ()=>controller.abort();
  },[]);
  const total=rows?.reduce((n,r)=>n+Number(r.bytes),0)||1;
  return <section className="rounded-xl border border-[var(--line)] p-5 text-sm space-y-3">
    <h3 className="font-semibold">Storage by file type</h3>
    {error?"Unable to load usage.":!rows?"Checking usage…":!rows.length?"No files yet.":rows.map(r=><div key={r.category}>
      <div className="flex justify-between"><span>{r.category} · {r.count}</span><span>{formatBytes(Number(r.bytes))}</span></div>
      <progress aria-label={r.category} className="h-1.5 w-full" value={Number(r.bytes)} max={total}/>
    </div>)}
  </section>;
}
