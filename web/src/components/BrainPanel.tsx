"use client";
import { ScanLoader } from "./DriveLoaders";
import React,{useState,useRef,useEffect,useMemo} from "react";
import {BrainCircuit,Maximize2,Minimize2,X,Plus,Send,Paperclip,FileText,ShieldCheck,History,Network,MessageSquare,Pin,Trash2,Check,ArrowUpRight} from "lucide-react";
import {knowledge,risky,describe,type Doc,type Language,type Snapshot,type RecordRow,type TextIndex,type Message} from "@/lib/brain";
import {conversation,followUp} from "@/lib/conversation";
import {prepare,askModel,type Proposal} from "@/lib/assistant-answer";
import {extract} from "@/lib/extract";
import {formatBytes} from "@/lib/format";
import {FormattedMessage} from "./MessageText";
import {AssistantVoice} from "./AssistantVoice";
import {TypingDots} from "./LoadingUI";
import "./brain.css";

type Props={open:boolean;onClose:()=>void;folderId:string|null;onPreview:(file:Doc)=>void;onShare:(file:Doc,hours?:string)=>void;onOrganize:()=>void;refresh:()=>void};
const tabs=["Chat","Files","Insights","Memory","History"] as const;
type Tab=typeof tabs[number];
const icons=[MessageSquare,Network,ShieldCheck,BrainCircuit,History];
const empty:Snapshot={files:[],folders:[],links:[],activity:[],records:[],model:false,usage:{fileCount:0,usedBytes:0,quotaBytes:0}};
const uuid=()=>crypto.randomUUID();
const localFile=(f:Doc)=>f.id.startsWith("local-");
export function FounderAiDrawer({open,onClose,folderId,onPreview,onShare,onOrganize,refresh}:Props){
  const [data,setData]=useState(empty);
  const [tab,setTab]=useState<Tab>("Chat");
  const [wide,setWide]=useState(false);
  const [busy,setBusy]=useState("");
  const [note,setNote]=useState("");
  const [input,setInput]=useState("");
  const [messages,setMessages]=useState<Message[]>([]);
  const [stream,setStream]=useState("");
  const [temp,setTemp]=useState(false);
  const [general,setGeneral]=useState(false);
  const [model,setModel]=useState(false);
  const [lang,setLang]=useState<Language>("English");
  const [memory,setMemory]=useState("");
  const [editing,setEditing]=useState("");
  const [filter,setFilter]=useState("");
  const [focus,setFocus]=useState("");
  const [proposal,setProposal]=useState<Proposal>();
  const [texts,setTexts]=useState<TextIndex>({});
  const [selected,setSelected]=useState<Doc[]>([]);
  const [thread,setThread]=useState("");
  const [limit,setLimit]=useState(30);
  const controller=useRef<AbortController|null>(null);
  const end=useRef<HTMLDivElement>(null);
  const picker=useRef<HTMLInputElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const brain=useMemo(()=>knowledge(data,texts),[data,texts]);
  const here=data.folders.find(f=>f.id===folderId)?.name||"My Drive";
  const scope=data.files.filter(f=>f.folder_id===folderId);
  const memories=data.records.filter(r=>r.kind==="memory");
  const chats=data.records.filter(r=>r.kind==="chat").sort((a,b)=>b.pinned-a.pinned||b.updated_at.localeCompare(a.updated_at));
  const active=brain.nodes.find(n=>n.file.id===focus);
  const last=messages.filter(m=>m.role==="assistant").at(-1)?.content||"";
  function reset(temporary=false){
    setMessages([]);setInput("");setSelected([]);setProposal(undefined);setThread("");setTemp(temporary);setTab("Chat");setNote("");setStream("");setModel(false);
    if(temp||temporary)setTexts({});
  }
  useEffect(()=>{
    if(!open)return;
    const c=new AbortController();
    setNote("");setBusy("Opening Drive");
    fetch("/api/assistant",{signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),cache:"no-store"}).then(async res=>{
      if(!res.ok)throw Error();
      const d:Snapshot=await res.json();
      if(c.signal.aborted)return;
      setData(d);setSelected(prev=>d.files.filter(f=>prev.some(p=>p.id===f.id)));
    }).catch(()=>{if(!c.signal.aborted)setNote("Could not load Drive. Reopen the assistant to retry.")}).finally(()=>{if(!c.signal.aborted)setBusy("")});
    const previous=document.activeElement as HTMLElement|null;
    panel.current?.focus();
    return ()=>{c.abort();controller.current?.abort();previous?.focus()};
  },[open]);
  useEffect(()=>{if(open&&tab==="Chat")end.current?.scrollIntoView({block:"nearest"})},[messages,busy,stream,open,tab]);
  if(!open)return null;
  function close(){controller.current?.abort();controller.current=null;if(temp)reset();setTexts({});setSelected([]);setModel(false);setStream("");onClose()}
  async function save(row:Pick<RecordRow,"id"|"kind"|"payload"|"pinned">,remove=false){
    try{
      const r=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...row,remove})});
      if(!r.ok)throw Error();
      const {updated_at}=await r.json();
      setData(prev=>({...prev,records:[...(remove?[]:[{...row,updated_at}]),...prev.records.filter(x=>x.id!==row.id)]}));
      return true;
    }catch{setNote("Could not save that change. Check your connection or start a shorter chat.");return false}
  }
  async function read(files:Doc[],signal:AbortSignal,local:File[]=[]){
    const next={...texts};
    let skipped=0;
    for(const [i,file] of files.entries()){
      signal.throwIfAborted();
      if(next[file.id])continue;
      setBusy("Reading "+(i+1)+" of "+files.length+" · "+file.name);
      try{next[file.id]=(await extract(file,signal,local[i])).slice(0,80000)}
      catch{skipped++}
    }
    signal.throwIfAborted();setTexts(next);
    if(skipped)setNote(skipped+" files could not be read. Only metadata is available for those files.");
    return next;
  }
  async function scan(files:Doc[],local?:File[]){
    if(busy)return;
    const c=controller.current=new AbortController();
    setNote("");
    try{
      await read(files,c.signal,local);
      if(local){setSelected(prev=>[...prev,...files]);setTab("Chat")}
    }catch{setNote("Scan stopped.")}
    finally{setBusy("")}
  }
  function attach(list:FileList){
    if(general){setNote("Switch to Drive mode to attach documents.");return}
    const files=Array.from(list).slice(0,Math.max(0,10-selected.length));
    if(!files.length)return;
    void scan(files.map(f=>({id:"local-"+uuid(),name:f.name,size_bytes:f.size,mime_type:f.type,folder_id:null,updated_at:"",sha256:""})),files);
  }
  async function send(raw:string){
    const q=raw.trim();
    if(!q||busy)return;
    const c=controller.current=new AbortController();
    const history:Message[]=[...messages,{role:"user",content:q,mode:general?"general":"drive"}];
    setMessages(history);setInput("");setNote("");setProposal(undefined);setTab("Chat");setBusy("Thinking");
    try{
      const ref=followUp(q,messages,data.files);
      const chosen=ref.length?ref:selected;
      const reply=conversation(q,messages,lang,here,model&&data.model);
      let result:ReturnType<typeof prepare>=reply||general
        ? {answer:reply||"Connect an AI server and enable Use AI server for open-ended chat. You can also ask for help or switch to Drive to work with files.",files:[],proposal:undefined,factual:!!reply}
        : prepare(q,data,brain,folderId,chosen,texts,lang);
      let context=texts;
      if(!general&&!result.factual&&(chosen.length||/summar|compare|extract|invoice|receipt|read|خلاصہ|muqabla/i.test(q))){
        const candidates=chosen.length?chosen:result.files;
        if(candidates.length)context=await read(candidates,c.signal);
        result=prepare(q,data,knowledge(data,context),folderId,chosen,context,lang);
      }
      let content=result.answer;
      if(model&&data.model&&!result.factual&&!risky(q)){
        setBusy("Thinking");
        try{content=await askModel(q,messages,result.files,context,temp||general?[]:memories.map(m=>m.payload),lang,c.signal,setStream,general)||content}
        catch{if(!c.signal.aborted)setNote(general?"AI server unavailable. Check the connection and retry.":"AI service unavailable. Showing local results.")}
      }
      c.signal.throwIfAborted();
      const next:Message[]=[...history,{role:"assistant",content,ids:result.files.filter(f=>!localFile(f)).map(f=>f.id)}];
      setMessages(next);setProposal(result.proposal);
      if(!temp&&!c.signal.aborted){
        const id=thread||uuid();setThread(id);
        await save({id,kind:"chat",payload:JSON.stringify(next),pinned:chats.find(r=>r.id===id)?.pinned||0});
      }
    }catch{if(!c.signal.aborted)setNote("Unable to finish this request. Try again.")}
    finally{if(controller.current===c){controller.current=null;setBusy("");setStream("")}}
  }
  async function action(path:string,method:string,body?:object){
    if(busy)return;
    setBusy("Updating Drive");
    try{
      const r=await fetch(path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(!r.ok)throw Error();
      setProposal(undefined);refresh();
      const latest=await fetch("/api/assistant",{cache:"no-store"});
      if(!latest.ok)throw Error();
      setData(await latest.json());setNote("Drive updated.");
    }catch{setNote("Could not confirm the change. Refresh Drive before retrying.")}
    finally{setBusy("")}
  }
  const preview=(file:Doc)=>{if(temp)reset();setTexts({});setSelected([]);onPreview(file)};
  const prompts=general?["Hello","What can you do?","How are you?","What did I ask last?"]:lang==="Urdu"?["اس فولڈر کا خلاصہ","اسٹوریج","ڈپلیکیٹ","کل کیا ہوا"]:lang==="Roman Urdu"?["Meri files dikhao","Storage","Duplicate files","Kal kya badla"]:["Summarize this folder","Find duplicates","What changed yesterday?","Organize this folder"];
  const visible=filter?brain.search(filter,folderId):brain.nodes;
  return <div className="brain-backdrop" onClick={close}>
    <div ref={panel} tabIndex={-1} role="dialog" aria-label="f0undr AI" aria-modal="true" className={"brain-panel"+(wide?" brain-wide":"")} onClick={e=>e.stopPropagation()}
      onKeyDown={e=>{if(e.key==="Escape")close();if(e.key==="Tab"){const controls=panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled):not([hidden]),select,textarea");if(!controls?.length)return;const first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();attach(e.dataTransfer.files)}}>
      <header><div className="brain-logo"><BrainCircuit size={23}/></div><div className="min-w-0 flex-1"><strong>f0undr AI</strong><small className="block truncate">{here} · {scope.length} files</small></div>
        <button aria-label="New conversation" disabled={!!busy} onClick={()=>reset(temp)}><Plus size={19}/></button>
        <button aria-label={wide?"Use sidebar":"Full screen"} onClick={()=>setWide(!wide)}>{wide?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</button>
        <button aria-label="Close assistant" onClick={close}><X size={20}/></button>
      </header>
      <nav>{tabs.map((t,i)=>{const Icon=icons[i];return <button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);setNote("")}}><Icon size={15}/>{t}</button>})}</nav>
      <main key={tab}>
        {tab==="Chat"&&<>
          {!messages.length&&<div className="brain-welcome">
            <div className="brain-orb"><BrainCircuit size={38} strokeWidth={1.55}/></div>
            <h2>{general?"Let’s talk":lang==="Urdu"?"آپ کی ڈرائیو میں کیا تلاش کریں؟":lang==="Roman Urdu"?"Drive mein kya dhoondein?":"What’s in your Drive?"}</h2>
            <p>{general?"This conversation does not include Drive files or saved preferences.":"Ask about "+here+", select files to compare, or drop a document here."}</p>
            <div className="brain-grid">{prompts.map(q=><button disabled={!!busy} key={q} onClick={()=>send(q)}>{q}<ArrowUpRight size={16}/></button>)}</div>
            {!general&&<button className="brain-brief" onClick={()=>setTab("Insights")}><ShieldCheck size={18}/>{brain.copies.length} extra {brain.copies.length===1?"copy":"copies"} · {data.links.length} active {data.links.length===1?"link":"links"} · {brain.expiring.length} expiring soon</button>}
          </div>}
          {messages.map((m,i)=><article key={i} className={"brain-"+m.role} dir="auto"><FormattedMessage content={m.content} isUser={m.role==="user"}/>
            {m.ids?.map(id=>{const file=data.files.find(f=>f.id===id);return file?<button key={id} className="brain-file" onClick={()=>preview(file)}><FileText size={16}/><span>{file.name}</span><small>{formatBytes(file.size_bytes)}</small><ArrowUpRight size={15}/></button>:null})}
          </article>)}
          {stream&&<article className="brain-assistant" dir="auto"><FormattedMessage content={stream} isUser={false}/></article>}
          {proposal&&<div className="brain-card">
            {proposal.kind==="create"&&<><input aria-label="New folder name" value={proposal.name} onChange={e=>setProposal({...proposal,name:e.target.value})}/><button className="primary" disabled={!proposal.name?.trim()||!!busy} onClick={()=>action("/api/items","POST",{name:proposal.name,parentId:folderId})}>Create in {here}</button></>}
            {proposal.kind==="organize"&&<button className="primary" onClick={()=>{close();onOrganize()}}>Review organization</button>}
            {proposal.kind==="cleanup"&&<button className="primary" onClick={()=>setTab("Insights")}>Review extra copies</button>}
            {proposal.kind==="share"&&proposal.file&&!localFile(proposal.file)&&<button className="primary" onClick={()=>{close();onShare(proposal.file!,proposal.hours)}}>Review {proposal.hours}h link</button>}
            <button onClick={()=>setProposal(undefined)}>Cancel</button>
          </div>}
          <div ref={end}/>
        </>}
        {tab==="Files"&&<>
          <h2>Explore connections</h2>
          <p>Search by topic, name or scanned text. Choose up to ten files to discuss.</p>
          <input type="search" placeholder="Search all owned files" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(30)}}/>
          <div className="brain-row"><button className="primary" disabled={!!busy||!scope.length} onClick={()=>scan(scope)}>Scan this folder</button>
          <button disabled={!!busy||!data.files.length} onClick={()=>scan(data.files)}>Scan all files</button>
          <button onClick={()=>{if(general){setMessages([]);setInput("");setThread("");setModel(false);setGeneral(false)}setTab("Chat")}}>Chat ({selected.length})</button></div>
          <p>Scans download supported files to this browser. Text clears on close. {Object.keys(texts).length} scanned.</p>
          {active&&<section className="brain-card"><strong>{active.file.name}</strong><p>{active.path||"My Drive"} · {active.tags.join(" · ")||active.file.mime_type}</p>
            <p>{describe(active.file,texts[active.file.id]||"","")}</p>
            {brain.relatedFiles(active.file).map(({file,reason})=><button className="brain-file" key={file.id} onClick={()=>setFocus(file.id)}><Network size={15}/><span>{file.name}</span><small>{reason}</small></button>)}
            <button onClick={()=>preview(active.file)}>Open file ↗</button></section>}
          {visible.slice(0,limit).map(({file,tags})=><div key={file.id} className="brain-row">
            <input aria-label={"Select "+file.name} type="checkbox" checked={selected.some(f=>f.id===file.id)} onChange={e=>setSelected(e.target.checked?[...selected,file].slice(0,10):selected.filter(f=>f.id!==file.id))}/>
            <button className="brain-file" onClick={()=>setFocus(file.id)}><FileText size={16}/><span>{file.name}</span><small>{tags.slice(0,2).join(" · ")}</small></button></div>)}
          {visible.length>limit&&<button onClick={()=>setLimit(limit+30)}>Show more</button>}
        </>}
        {tab==="Insights"&&<>
          <h2>Drive health</h2><p>{formatBytes(data.usage.usedBytes)} of {formatBytes(data.usage.quotaBytes)} used</p>
          <progress value={data.usage.usedBytes} max={data.usage.quotaBytes||1}/>
          <section className="brain-card"><strong>{brain.copies.length} extra {brain.copies.length===1?"copy":"copies"} · {formatBytes(brain.savings)}</strong>
            <p>Only matching SHA-256 hashes count. Empty Trash separately to reclaim space.</p>
            {brain.duplicates.map(group=><div key={group[0].id}><small>Keep {group[0].name}</small>{group.slice(1).map(f=><div className="brain-row" key={f.id}><button className="brain-file" onClick={()=>preview(f)}>{f.name}</button><button disabled={!!busy} onClick={()=>{if(confirm("Move "+f.name+" to Trash? This may affect existing links."))void action("/api/items/file/"+f.id,"PATCH",{trashed:true})}}>Move to Trash</button></div>)}</div>)}
          </section>
          <section className="brain-card"><strong>Privacy review · Public warnings · {brain.risks.length}</strong>
            <p>Checks names and scanned text for possible credentials or private documents, including shared parent folders. Review manually.</p>
            {brain.nodes.filter(n=>n.sensitive).map(n=><button className="brain-file" key={n.file.id} onClick={()=>preview(n.file)}><ShieldCheck size={16}/><span>{n.file.name}</span><small>{n.links.length?"Public access":"Review"}</small></button>)}
          </section>
          <section className="brain-card"><strong>Active links · {data.links.length} · Expiring within 3 days · {brain.expiring.length}</strong>
            {data.links.map(l=><div key={l.id} className="brain-row"><div className="flex-1 min-w-0"><b>{[...data.files,...data.folders].find(f=>f.id===l.resource_id)?.name||"Unavailable item"}</b><small className="block">{l.protected?"Password protected":"Anyone with link"} · {l.expires_at?new Date(l.expires_at).toLocaleDateString():"No expiry"} · {l.download_count} downloads</small></div><button disabled={!!busy} onClick={()=>{if(confirm("Revoke this public link?"))void action("/api/shares?linkId="+encodeURIComponent(l.id),"DELETE")}}>Revoke</button></div>)}
          </section>
        </>}
        {tab==="Memory"&&<>
          <h2>Personal preferences</h2><p>Save preferences for future AI replies. Temporary chats skip memory. Avoid secrets.</p>
          <textarea placeholder="Example: Group receipts by client and month" value={memory} maxLength={500} onChange={e=>setMemory(e.target.value)}/>
          <button className="primary" disabled={!memory.trim()||risky(memory)} onClick={async()=>{if(await save({id:editing||uuid(),kind:"memory",payload:memory.trim(),pinned:0})){setMemory("");setEditing("")}}}>{editing?"Update":"Remember"}</button>
          {risky(memory)&&<p>Remove potentially sensitive information.</p>}
          {memories.map(r=><div className="brain-card" key={r.id}>{r.payload}<div className="brain-row"><button onClick={()=>{setEditing(r.id);setMemory(r.payload)}}>Edit</button><button onClick={()=>{if(confirm("Forget this preference?"))void save(r,true)}}>Forget</button></div></div>)}
        </>}
        {tab==="History"&&<>
          <h2>Conversations</h2><p>Saved to your account. Temporary chats disappear when you close the assistant.</p>
          {!chats.length&&<p>No saved conversations yet.</p>}
          {chats.map(r=><div className="brain-row" key={r.id}><button className="brain-file" disabled={!!busy} onClick={()=>{reset();setGeneral(JSON.parse(r.payload)[0]?.mode==="general");setThread(r.id);setMessages(JSON.parse(r.payload))}}><span>{JSON.parse(r.payload)[0]?.content}</span></button><button aria-label={r.pinned?"Unpin":"Pin"} aria-pressed={!!r.pinned} onClick={()=>save({...r,pinned:r.pinned?0:1})}><Pin size={16}/></button><button aria-label="Delete chat" onClick={()=>{if(confirm("Delete this conversation?")){if(thread===r.id)reset();void save(r,true)}}}><Trash2 size={16}/></button></div>)}
        </>}
      </main>
      {busy.startsWith("Reading ")&&<ScanLoader/>}
      {busy&&<div className="brain-row brain-status" role="status"><BrainCircuit className="brain-pulse" size={19}/><span>{busy}</span><TypingDots/>{controller.current&&<button onClick={()=>controller.current?.abort()}>Stop</button>}</div>}
      {note&&<div role="status" className="brain-status">{note}</div>}
      {tab==="Chat"&&<footer>
        <div className="brain-row">
          <select aria-label="Conversation mode" disabled={!!busy} value={general?"general":"drive"} onChange={e=>{reset(temp);setGeneral(e.target.value==="general")}}>
            <option value="drive">Drive</option><option value="general">General chat</option>
          </select>
          <select aria-label="Reply language" value={lang} onChange={e=>setLang(e.target.value as Language)}>{["English","Urdu","Roman Urdu"].map(l=><option key={l}>{l}</option>)}</select>
          <label><input type="checkbox" disabled={!!busy} checked={temp} onChange={e=>reset(e.target.checked)}/> Temporary</label>
          {data.model&&<label><input type="checkbox" checked={model} onChange={e=>setModel(e.target.checked)}/> Use AI server</label>}
        </div>
        {model&&<small>{general?"Only your messages and replies in this conversation go to the AI server.":"Sends questions, recent chat, relevant filenames, excerpts and enabled preferences to f0undr AI."}</small>}
        {selected.length>0&&<div className="brain-row flex-wrap">{selected.map(f=><button key={f.id} onClick={()=>setSelected(selected.filter(s=>s.id!==f.id))}>{f.name} ×</button>)}</div>}
        <form onSubmit={e=>{e.preventDefault();void send(input)}}>
          <input hidden multiple type="file" ref={picker} onChange={e=>{if(e.target.files)attach(e.target.files);e.target.value=""}}/>
          <button type="button" aria-label="Attach documents" disabled={!!busy||general} onClick={()=>picker.current?.click()}><Paperclip size={18}/></button>
          <input dir="auto" aria-label="Message f0undr AI" placeholder={general?"Message f0undr AI…":"Ask about your Drive…"} value={input} maxLength={4000} onChange={e=>setInput(e.target.value)}/>
          <AssistantVoice answer={last} language={lang} notice={setNote} disabled={!!busy} onText={setInput}/>
          <button className="primary" aria-label="Send" disabled={!!busy||!input.trim()}><Send size={17}/></button>
        </form>
        <small>{temp?"Temporary · Not saved to Drive":"Chats saved to your account"} · {model?"AI server":"Local analysis"}</small>
      </footer>}
    </div>
  </div>;
}
