"use client";
import {useState} from "react";
export default function Request(){
 const [message,setMessage]=useState("");
 return <main className="min-h-screen grid place-items-center p-6"><form className="grid gap-4 p-6 rounded-xl border border-[var(--line)] bg-[var(--surface)]" onSubmit={async e=>{
 e.preventDefault();const body=new FormData(e.currentTarget);
 setMessage("Uploading…");
 try{const res=await fetch("/api/drop?token="+encodeURIComponent(location.hash.slice(1)),{method:"POST",body});setMessage(res.ok?"File delivered":"Check the file size and request link.")}catch{setMessage("Upload interrupted.")}
 }}>
 <h1 className="text-xl font-semibold">Send a file to Drive</h1><p>One PDF, text file, PNG or JPEG up to 3.9 MB</p>
 <input required type="file" name="file" accept=".pdf,.txt,.png,.jpg,.jpeg"/>
 <button className="bg-[var(--accent)] text-[var(--on-accent)] rounded-lg p-2" disabled={message==="Uploading…"||message==="File delivered"}>Send file</button><p role="status">{message}</p>
 </form></main>
}
