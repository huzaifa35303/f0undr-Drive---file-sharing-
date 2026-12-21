"use client";

import { ScanSuccess } from "./DriveLoaders";
import {ReviewForm} from "./Security";
import { PasswordForm } from "./PasswordForm";
import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { DriveUser, StorageUsage } from "@/lib/format";
import { LegalFooter } from "./LegalFooter";
import { HumanCheck, type Proof } from "./HumanCheck";
import { AuthMark, InlineSpinner } from "./LoadingUI";

interface AuthScreenProps {
  hasUsers: boolean;
  onAuthenticated: (user: DriveUser, usage: StorageUsage, listing?: Promise<Response|null>) => void;
}

export function AuthScreen({ hasUsers, onAuthenticated }: AuthScreenProps) {
  const [recover,setRecover]=useState(false);
  const [mode, setMode] = useState<"login" | "register">(hasUsers ? "login" : "register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [step,setStep]=useState<{ticket:string}|null>(null);
  const [accountKey,setAccountKey]=useState("");
  const [human,setHuman]=useState<Proof|null>(null);
  const [revision,setRevision]=useState(0);
  const [appeal,setAppeal]=useState("");
  const [mail,setMail]=useState<{emailChallenge:string;email:string}|null>(null);
  const [code,setCode]=useState("");
  function restart(){
    setMail(null);setCode("");setFederated(false);setLinkIdentity(false);
    setAppeal("");
    setStep(null);setPassword("");setAccountKey("");setVerified(false);
    setHuman(null);setRevision(n=>n+1);setError(null);
  }
  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [linkIdentity,setLinkIdentity]=useState(false);
  const [federated, setFederated] = useState(false);
  React.useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("identity");
    if (status === "failed") setError("Could not connect to f0undr Accounts. Try again.");
    if (status === "offline") setError("f0undr sign-in is not configured yet. Use your Drive password.");
    if (status === "ready") {
      setFederated(true);
      setMode("login");
      void submit(true);
    }
    if (status) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading||(!step&&(mail?code.length!==6:!human))) return;
    await submit(false);
  }

  async function submit(fromAccounts:boolean) {
    if(loading)return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        signal: AbortSignal.timeout(20000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fromAccounts ? {action:"login",federated:true} : step ? {action:"key",linkIdentity,ticket:step.ticket,key:accountKey} : {
          action: mode, human, linkIdentity, emailChallenge:mail?.emailChallenge, code, federated,
          email,
          password,
          name,
          ageConfirmed,
          acceptedTerms,
          marketingOptIn,
        }),
      });
      const data = await res.json();
      if(res.status===202 && data.emailChallenge){
        setLinkIdentity(data.next==="link");
        if(data.next==="link"){
          setMode("login");setEmail(data.email);setPassword("");
        }
        if(data.next==="register"){
          setMode("register");setName(data.name);setEmail(data.email);
          if(!mail){setMarketingOptIn(false);setAgeConfirmed(false);setAcceptedTerms(false);}
        }
        setMail(data);setHuman(null);setCode("");return;
      }
      if(res.status===202&&data.ticket){
        setMail(null);setCode("");setStep({ticket:data.ticket});setPassword("");setHuman(null);return;
      }
      if(data.appealTicket){restart();setAppeal(data.appealTicket);setError(data.error);return;}
      if (!res.ok) {
        if(fromAccounts && !mail)setFederated(false);
        if(data.restart)restart();
        else if(!step){setHuman(null);setRevision(n=>n+1)}
        else {setAccountKey("");}
        setError(data.error ?? "Authentication failed.");
        return;
      }
      if (!data.user || !data.usage) throw new Error("Incomplete session");
      const listing=data.user.storageChosen ? fetch("/api/items?section=my-drive",{cache:"no-store",signal:AbortSignal.timeout(15000)}).catch(()=>null) : undefined;
      setVerified(true);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        await new Promise(resolve => window.setTimeout(resolve, 420));
      }
      onAuthenticated(data.user, data.usage,listing);
    } catch {
      if(!step){setHuman(null);setRevision(n=>n+1)}
      if(fromAccounts && !mail)setFederated(false);
      setVerified(false);
      setError("Network error while authenticating.");
    } finally {
      setLoading(false);
    }
  }

  const consent = mode === "register" && (
                <div className="space-y-2.5 pt-1 text-xs text-[var(--ink-muted)]">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={ageConfirmed}
                      onChange={(e) => setAgeConfirmed(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--line)]"
                    />
                    <span>
                      I confirm I am at least 13 years old (or have verifiable parental/guardian consent).
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--line)]"
                    />
                    <span>
                      I agree to the{" "}
                      <Link href="/privacy" className="text-[var(--accent)] underline">
                        Privacy Policy
                      </Link>
                      ,{" "}
                      <Link href="/terms" className="text-[var(--accent)] underline">
                        Terms of Service
                      </Link>
                      , and{" "}
                      <Link href="/refund" className="text-[var(--accent)] underline">
                        Refund Policy
                      </Link>
                      , and grant a limited license to store and transmit my uploaded images and files solely to operate my Drive.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={marketingOptIn}
                      onChange={(e) => setMarketingOptIn(e.target.checked)}
                      className="mt-0.5 rounded border-[var(--line)]"
                    />
                    <span>
                      Send me optional f0undr product updates. I can unsubscribe anytime.
                    </span>
                  </label>
                </div>
              );

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col">
      {loading&&!verified&&<div role="status" aria-label="Checking sign-in" className="fd-loading-line"/>}
      {verified && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-50 grid place-items-center bg-[var(--bg)] p-6 text-center">
          <div className="grid justify-items-center gap-5">
            <ScanSuccess/>
            <p className="text-lg font-semibold tracking-tight">
              {verified ? "Signed in"
                : (mode === "login" ? "Verifying your sign-in…" : "Creating your account…")}
            </p>
          </div>
        </div>
      )}
      <div inert={loading} className="flex-1 flex flex-col-reverse lg:flex-row">
        <div className="lg:w-1/2 bg-[var(--surface)] border-b lg:border-b-0 lg:border-r border-[var(--line)] p-8 lg:p-16 flex flex-col justify-between">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" width="40" height="40" alt="" />
            <div>
              <span className="text-xl font-semibold tracking-tight text-[var(--ink)] block">f0undr Drive</span>
              <span className="text-xs text-[var(--ink-muted)]">by f0undr Team</span>
            </div>
          </div>

          <div className="my-12 max-w-md">
            <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-[var(--ink)] leading-tight">
              Keep your files private. Choose who gets access.
            </h1>
            <p className="mt-4 text-base text-[var(--ink-muted)] leading-relaxed">
              Upload entire folders, search documents, and share files with specific people or through password-protected links.
            </p>

                      </div>

          <p className="text-xs text-[var(--ink-muted)]">
            f0undr Drive
          </p>
        </div>

        <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 sm:p-8 shadow-sm">
            {recover ? <PasswordForm email={email} back={()=>{restart();setRecover(false)}}/> : <>
            {!hasUsers && (
              <div className="mb-5 p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/25 text-xs text-[var(--ink)] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  The first account you create becomes the Drive administrator.
                </span>
              </div>
            )}

            {!federated && !linkIdentity && !step && !mail && <div className="flex gap-2 p-1 rounded-lg bg-[var(--surface-muted)] mb-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => {
                  restart();setMode("login");
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === "login"
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => {
                  restart();setLinkIdentity(false);setMode("register");
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === "register"
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                Create account
              </button>
            </div>}

            {appeal?<div className="space-y-4"><p role="alert">{error}</p><ReviewForm ticket={appeal} done={restart}/></div>:<form onSubmit={handleSubmit} className="space-y-4" aria-busy={loading}>
              {!mail && !step && !federated && <>
                <a className="block rounded-lg border border-[var(--line)] py-3 text-center text-sm font-medium hover:bg-[var(--surface-muted)]" href="/api/auth/f0undr?start=1">
                  <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="grid size-6 place-items-center rounded-md bg-[#64e6db] font-bold text-black">f.</span>Continue with f0undr</span>
                </a>
              {mode === "register" && (
                <div>
                  <label htmlFor="auth-name" className="block text-sm font-medium text-[var(--ink)] mb-1.5">
                    Full name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-3" aria-hidden="true" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                    />
                  </div>
                </div>
              )}

              {!federated && <>
              <div>
                <label htmlFor="auth-email" className="block text-sm font-medium text-[var(--ink)] mb-1.5">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-3" aria-hidden="true" />
                  <input
                    id="auth-email" readOnly={linkIdentity}
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-sm font-medium text-[var(--ink)] mb-1.5">
                  {mode === "login" ? "Drive or linked f0undr password" : "Create a Drive password"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-3" aria-hidden="true" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "login" ? "Enter your password" : "Minimum 8 characters"}
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                  />
                </div>
              </div>


              {mode==="login" && <div className="space-y-2 text-xs text-[var(--ink-muted)]">
                <p>Signed up with f0undr? Use your current f0undr password. Accounts checks it for linked emails.</p>
                <div className="flex flex-wrap justify-between gap-2">
                  <button type="button" className="underline" onClick={()=>{restart();setRecover(true)}}>Reset Drive password</button>
                  <a className="underline" href="https://accounts.f0undrteam.site/forgot-password">Reset f0undr password</a>
                </div>
              </div>}
              </>}
              {consent}

              </>}
              {!mail&&step&&<section className="space-y-3 fd-key-step">
                <h2 className="font-semibold">Enter your account key</h2>
                <p className="text-xs text-[var(--ink-muted)]">Three incorrect attempts lock your account for review.</p>
                <label className="block text-sm">Account key
                  <input autoFocus={!!step} autoComplete="off" required type="password" minLength={1} maxLength={128} value={accountKey} onChange={e=>{setAccountKey(e.target.value);setError(null)}} className="mt-1 block w-full rounded-lg border border-[var(--line)] px-3 py-2.5"/>
                </label>
                {step&&<button className="text-sm text-[var(--accent)]" type="button" onClick={restart}>Back to sign-in</button>}
              </section>}
              {mail && <section className="space-y-3">
                <h2 className="text-xl font-semibold tracking-tight">{linkIdentity?"Link your Drive account":federated?"Verify your Drive account":"Verify your email"}</h2>
                {linkIdentity && <p className="text-sm">Verify your email to connect your existing Drive files to this f0undr account.</p>}
                {federated&&!linkIdentity&&<p className="text-sm break-words">{name} · 5 GB included</p>}
                <p className="text-sm break-words">Enter the six-digit code sent to {mail.email}. It expires in 10 minutes.</p>
                <input autoFocus required aria-label="Email verification code" autoComplete="one-time-code" inputMode="numeric" maxLength={6}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] p-3 text-center text-xl tracking-[0.3em]"
                  value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,""))}/>
                {federated ? <>
                  {!linkIdentity && consent}
                  <div className="flex justify-between text-sm"><a className="underline" href="/">Cancel</a>
                    <button type="button" disabled={loading} className="underline" onClick={()=>submit(true)}>Resend code</button>
                  </div>
                </> : <button type="button" disabled={loading} className="text-sm underline" onClick={()=>{setMail(null);setCode("");setError(null);setRevision(n=>n+1)}}>Back to change email or request another code</button>}
              </section>}
              {federated&&!mail&&!step&&<p role="status" className="py-4 text-center text-sm">Connecting to f0undr Drive…</p>}
              {!federated&&!mail&&!step&&<HumanCheck key={revision} purpose="auth" onChange={setHuman}/>}
              {error && (
                <div role="alert" className="flex items-center gap-3 p-3 rounded-lg bg-[var(--danger-soft)] text-[var(--danger)] text-sm">
                  <AuthMark state="failed" />
                  {error}
                </div>
              )}

              {(!federated||mail||step)&&<button
                type="submit"
                disabled={loading||(!step&&(mail?code.length!==6:!human))}
                className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
              >
                {loading ? (
                  <>

                    <InlineSpinner/><span>{step?"Checking key…":"Verifying…"}</span>
                  </>
                ) : (
                  <>
                    <span>{mail?(linkIdentity?"Verify and link account":federated?"Verify and open Drive":"Verify email"):step?"Verify key and sign in":mode==="login"?"Continue":"Create account"}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>}
            </form>}
            </>}
          </div>
        </div>
      </div>

      <LegalFooter />
    </div>
  );
}
