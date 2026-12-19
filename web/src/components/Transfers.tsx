import { useEffect, useRef, useState } from "react";
import { formatBytes } from "@/lib/format";

type Entry = {file:File; relativePath:string};
type Job = Entry & {direct?:boolean;id:string; folderId:string|null; state:"Queued"|"Uploading"|"Paused"|"Failed"|"Saving"|"Done"; bytes:number; speed:number; error?:string; controller?:AbortController};
const MB = 1024*1024;
const chunked = (job:Job)=> !job.direct && job.file.size>2*MB && job.file.size<=128*MB;
const route = (job:Job)=>"/api/files/chunks?id="+job.id+"&action=";
async function send(job:Job, update:()=>void):Promise<void> {
  const {file,folderId,relativePath}=job;
  const signal=job.controller!.signal;
  const post=async (url:string, body?:object)=>{
    const res=await fetch(url,{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok) throw Error(data.error||"Upload failed");
    return data;
  };
  const meta={name:file.name,relativePath,mimeType:file.type,sizeBytes:file.size};
  const transfer=(url:string,body:Blob|FormData,start:number,method="POST",mime?:string)=>new Promise<void>((resolve,reject)=>{
    signal.throwIfAborted();
    const xhr=new XMLHttpRequest();
    xhr.open(method,url);
    if(mime) xhr.setRequestHeader("Content-Type",mime);
    const abort=()=>xhr.abort();
    signal.addEventListener("abort",abort,{once:true});
    xhr.onloadend=()=>signal.removeEventListener("abort",abort);
    const began=performance.now();
    xhr.upload.onprogress=e=>{
      job.bytes=Math.min(file.size,start+e.loaded);
      job.speed=e.loaded*1000/Math.max(1,performance.now()-began);
      update();
    };
    xhr.onerror=xhr.onabort=()=>reject(Error("Transfer interrupted"));
    xhr.onload=()=>{
      if(xhr.status>=200 && xhr.status<300) return resolve();
      let message="Upload failed ("+xhr.status+")";
      try {message=JSON.parse(xhr.responseText).error || message;}catch {}
      reject(Error(message));
    };
    xhr.send(body);
  });
  const saving=()=>{signal.throwIfAborted();job.state="Saving";update()};
  if(chunked(job)){
    const base=route(job);
    const status=await post(base+"status");
    if(status.unsupported){job.direct=true;return await send(job,update)}
    if(status.done)return;
    for(let i=status.offset;i<file.size;i+=2*MB){
      await transfer(base+"append&offset="+i,file.slice(i,i+2*MB),i);
    }
    saving();
    await post(base+"finish",{...meta,type:file.type,size:file.size,folderId});
    return;
  }
  const plan=await post("/api/files/presign",{folderId,items:[meta]});
  if(plan.mode==="presigned"){
    const {uploadUrl,...slot}=plan.uploads[0];
    await transfer(uploadUrl,file,0,"PUT",slot.mimeType);
    saving();
    const sha256=crypto.subtle && file.size<=64*MB ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),n=>n.toString(16).padStart(2,"0")).join("") : undefined;
    await post("/api/files/complete",{ownerId:plan.ownerId,items:[{...slot,sha256}]});
  }else{
    const form=new FormData();
    form.append("files",file);
    form.append("relativePaths",relativePath);
    if(folderId)form.append("folderId",folderId);
    await transfer("/api/files/upload",form,0);
  }
}

export function useTransfers(refresh:()=>void){
  const queue=useRef<Job[]>([]);
  const running=useRef(false);
  const latest=useRef(refresh);
  latest.current=refresh;
  const [,render]=useState(0);
  const update=()=>render(n=>n+1);
  useEffect(()=>()=>{for(const job of queue.current)job.controller?.abort();queue.current=[]},[]);
  async function run(){
    if(running.current)return;
    running.current=true;
    let changed=false;
    try{
      for(;;){
        const job=queue.current.find(j=>j.state==="Queued");
        if(!job)break;
        job.controller=new AbortController();
        job.state="Uploading";job.error="";job.speed=0;update();
        try{await send(job,update);job.state="Done";job.bytes=job.file.size;changed=true}
        catch(e){job.state=job.controller.signal.aborted?"Paused":"Failed";job.error=job.state==="Failed"?String(e):""}
        update();
      }
    }finally{running.current=false;if(changed)latest.current()}
  }
  function enqueue(entries:Entry[],folderId:string|null,direct=false){
    for(const entry of entries)queue.current.push({...entry,direct,id:crypto.randomUUID(),folderId,state:"Queued",speed:0,bytes:0});
    update();void run();
  }
  function remove(job:Job){
    job.controller?.abort();
    queue.current=queue.current.filter(j=>j!==job);
    if(chunked(job)&&job.state!=="Done")void fetch(route(job)+"cancel",{method:"POST"}).catch(()=>{});
    update();
  }
  const jobs=queue.current;
  const panel=jobs.length>0 && <aside aria-label="Uploads" className="fixed bottom-5 left-4 z-50 w-80 max-w-[92vw] max-h-[45vh] overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-xl text-xs">
    <div className="flex justify-between mb-2"><strong>Uploads · {jobs.filter(j=>j.state==="Done").length} of {jobs.length}</strong>
    <button onClick={()=>{queue.current=jobs.filter(j=>j.state!=="Done");update()}}>Clear finished</button></div>
    {jobs.map(j=><div key={j.id} className="border-t border-[var(--line)] py-2">
      <p className="truncate" title={j.relativePath}>{j.file.name}</p>
      <progress className="w-full accent-[var(--accent)]" max={j.file.size||1} value={j.state==="Done"?j.file.size||1:j.bytes}/>
      <div className="flex gap-2"><span className="mr-auto">{j.state} {j.state==="Uploading" && Math.floor(100*j.bytes/(j.file.size||1))+"% · "+formatBytes(Math.round(j.speed))+"/s"}</span>
      {j.state==="Uploading"&&chunked(j)&&<button onClick={()=>j.controller?.abort()}>Pause</button>}
      {(j.state==="Paused"||j.state==="Failed")&&<button onClick={()=>{j.state="Queued";void run()}}>{chunked(j)?"Resume":"Retry"}</button>}
      {j.state!=="Saving"&&j.state!=="Done"&&<button onClick={()=>remove(j)}>Cancel</button>}</div>
      {j.error&&<p role="alert">{j.error}</p>}
    </div>)}
  </aside>;
  return {enqueue,uploading:running.current,panel};
}
