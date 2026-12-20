"use client";
import {useEffect,useState} from "react";
import {send} from "./Library";
import {formatBytes} from "@/lib/format";

async function derive(password:string,salt:Uint8Array<ArrayBuffer>){
 const root=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},root,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
function encode(bytes:Uint8Array){
 let raw="";
 for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(raw);
}
export function Vault(){
 const [entries,setEntries]=useState<{id:string;bytes:number}[]>([]);
 const [status,setStatus]=useState("");
 const [busy,setBusy]=useState(false);
 const reload=()=>send({action:"vault"}).then(setEntries).catch(()=>setStatus("Cannot load vault."));
 useEffect(()=>{void reload()},[]);
 async function processFile(form:HTMLFormElement,id?:string){
   const data=new FormData(form),pass=String(data.get("password"));
   if(pass.length<12)return setStatus("Enter a passphrase of at least 12 characters.");
   setBusy(true);
   try{
     if(id){
       const {payload}=await send({action:"unlock",id});
       const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
       const key=await derive(pass,bytes.slice(0,16));
       const plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(16,28)},key,bytes.slice(28)));
       const end=plain.indexOf(0);
       if(end<0)throw Error();
       const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([plain.slice(end+1)]));a.download=new TextDecoder().decode(plain.slice(0,end));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
       setStatus("Download started.");
     }else{
       const file=data.get("file");
       if(!(file instanceof File)||!file.name||file.size>2*1024**2)return setStatus("Choose a file up to 2 MB.");
       if(data.get("repeat")!==pass)return setStatus("Passphrases must match.");
       const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
       const key=await derive(pass,salt);
       const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,await new Blob([file.name,"\0",file]).arrayBuffer());
       await send({action:"lock",payload:encode(new Uint8Array(await new Blob([salt,iv,encrypted]).arrayBuffer()))});
       await reload();setStatus("Encrypted copy saved.");
     }
     form.reset();
   }catch{setStatus("Check your passphrase, connection and available space.")}
   finally{setBusy(false)}
 }
 return <form className="grid gap-3 rounded-xl p-4 bg-[var(--surface)]" onSubmit={e=>{e.preventDefault();void processFile(e.currentTarget)}}>
   <strong>Personal vault</strong><p>Save an encrypted copy up to 2 MB. Each entry has its own passphrase. Keep it safe. Lost passphrases cannot be recovered. The original stays where it is.</p>
   <input className="p-2 rounded-lg bg-[var(--bg)]" type="password" name="password" autoComplete="off" placeholder="Vault passphrase · 12+ characters"/>
   {entries.map((v,i)=><div key={v.id}>Entry {i+1} · {formatBytes(v.bytes)} <button type="button" disabled={busy} onClick={e=>processFile(e.currentTarget.form!,v.id)}>Unlock and download</button> <button type="button" disabled={busy} onClick={()=>{if(confirm("Permanently delete this encrypted copy?"))void send({action:"removeVault",id:v.id}).then(reload).catch(()=>setStatus("Could not delete."))}}>Delete</button></div>)}
   <input type="file" name="file"/><input className="p-2 rounded-lg bg-[var(--bg)]" type="password" autoComplete="new-password" name="repeat" placeholder="Confirm passphrase for a new entry"/>
   <button disabled={busy} className="rounded-lg p-2 bg-[var(--accent)] text-[var(--on-accent)]">{busy?"Working…":"Encrypt and save"}</button><div role="status">{status}</div>
 </form>
}
