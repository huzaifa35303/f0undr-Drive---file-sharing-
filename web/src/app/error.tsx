"use client";

import { useEffect } from "react";

export default function ErrorView({error, reset}:{error:Error & {digest?:string};reset:()=>void}){
  useEffect(()=>{
    console.error("Application render failed",error.digest || "client");
  },[error]);
  return <main className="mx-auto max-w-lg space-y-5 px-6 py-20">
    <h1 className="text-2xl font-semibold">We couldn’t open this page</h1>
    <p>Try loading it again. If the problem continues, check service status or report the issue.</p>
    {error.digest && <p className="text-sm">Reference {error.digest}</p>}
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <button className="rounded-lg border px-4 py-2" onClick={reset}>Try again</button>
      <a className="underline" href="/status">Service status</a>
      <a className="underline" href={"mailto:huzaifa.f0undr@gmail.com?subject="+encodeURIComponent("Drive issue "+(error.digest || ""))}>Report issue</a>
    </div>
  </main>;
}
