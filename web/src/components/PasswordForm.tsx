"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, LoaderCircle } from "lucide-react";
import { HumanCheck, type Proof } from "./HumanCheck";

const field="mt-1.5 block w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)]";
const primary="flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--on-accent)] disabled:opacity-50";

export function PasswordForm({email:initial,back}:{email:string;back?:()=>void}) {
  const [recover,setRecover]=useState(false);
  const reset=!!back || recover;
  const [email,setEmail]=useState(initial);
  const [challenge,setChallenge]=useState("");
  const [human,setHuman]=useState<Proof|null>(null);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [done,setDone]=useState(false);
  const request=reset&&!challenge;

  function startOver(){
    setChallenge("");setHuman(null);setRevision(n=>n+1);setError("");
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    if(!request && values.password!==values.confirmPassword){setError("The passwords don’t match.");return;}
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/auth/password",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...values,email,human,emailChallenge:challenge,action:request?"request":reset?"reset":"change"}),
        signal:AbortSignal.timeout(20000)
      });
      const data=await response.json();
      if(!response.ok){
        if(data.restart)startOver();
        setError(data.error || "Please try again.");return;
      }
      if(response.status===202 && data.emailChallenge)setChallenge(data.emailChallenge);
      else setDone(true);
    }catch{setError("Couldn’t reach Drive. Check your connection and try again.");}
    finally{
      setBusy(false);
      if(request){setHuman(null);setRevision(n=>n+1);}
    }
  }

  if(done)return <div role="status" className="space-y-3 text-sm">
    <CheckCircle2 className="text-[var(--success)]"/>
    <h2 className="text-base font-semibold">Password updated</h2>
    <p>All devices have been signed out. Sign in with your new password.</p>
    <a className={primary} href="/">Return to sign-in</a>
  </div>;

  return <form onSubmit={submit} className="space-y-4 text-sm" aria-busy={busy}>
    <h2 className="text-base font-semibold">{reset?"Reset your Drive password":"Change Drive password"}</h2>
    {request ? <>
      <p className="text-[var(--ink-muted)]">Enter your Drive email to request a six-digit reset code.</p>
      <label className="block">Email address<input className={field} autoFocus readOnly={recover} type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
      <HumanCheck key={revision} purpose="password-reset" onChange={setHuman}/>
    </> : <>
      {reset ? <>
        <p className="break-words text-[var(--ink-muted)]">If {email} has a Drive account, look for a code in your inbox. It expires in 10 minutes.</p>
        <label className="block">Reset code<input className={field+" tracking-[0.25em]"} name="code" required autoFocus inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code"/></label>
        <button type="button" disabled={busy} onClick={startOver} className="underline">Request another code</button>
      </> : <label className="block">Current password<input className={field} name="current" required type="password" autoComplete="current-password" maxLength={1024}/></label>}
      {!reset && <button type="button" className="underline" disabled={busy} onClick={()=>{startOver();setRecover(true)}}>Forgot your password? Reset by email</button>}
      <label className="block">New password<input className={field} name="password" required type="password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} maxLength={1024}/></label>
      <label className="block">Confirm new password<input className={field} name="confirmPassword" required type="password" autoComplete="new-password" minLength={8} maxLength={1024}/></label>
      <p className="text-xs leading-5 text-[var(--ink-muted)]">This signs out all devices. Your account key stays unchanged.</p>
    </>}
    {!reset&&challenge&&<div className="space-y-2">
      <label className="block break-words">Enter the code sent to {email}
        <input autoFocus className={field} required name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code"/>
      </label>
      <p className="text-xs text-[var(--ink-muted)]">Expires in 10 minutes.</p>
      <button type="button" className="underline" disabled={busy} onClick={startOver}>Request another code</button>
    </div>}
    {error&&<p role="alert" className="text-[var(--danger)]">{error}</p>}
    <button className={primary+" w-full"} disabled={busy||(request&&!human)}>
      {busy&&<LoaderCircle size={16} className="animate-spin"/>}
      {busy?"Please wait…":request?"Send reset code":!challenge?"Send verification code":"Verify and save password"}
    </button>
    {recover&&<button type="button" disabled={busy} className="w-full py-1 font-medium" onClick={()=>{startOver();setRecover(false)}}>Back to password settings</button>}
    {back&&<button type="button" className="w-full py-1 font-medium" disabled={busy} onClick={back}>Back to sign-in</button>}
  </form>;
}
