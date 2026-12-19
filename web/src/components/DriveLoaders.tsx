/*
From Uiverse.io by sahilxkhadka - https://uiverse.io/sahilxkhadka/proud-octopus-27
MIT License, Copyright (c) sahilxkhadka (Sahil Khadka)
*/
import styles from "./DriveLoaders.module.css";

export function ProfileSkeleton(){
  return <div role="status" aria-label="Loading users" className="relative flex w-64 max-w-full animate-pulse motion-reduce:animate-none gap-2 p-4">
    <div className="h-12 w-12 rounded-full bg-slate-400"/>
    <div className="flex-1">
      <div className="mb-1 h-5 w-3/5 rounded-lg bg-slate-400 text-lg"/>
      <div className="h-5 w-[90%] rounded-lg bg-slate-400 text-sm"/>
    </div>
    <div className="absolute bottom-5 right-0 h-4 w-4 rounded-full bg-slate-400"/>
  </div>;
}

export function DriveProgress(){
  return <div className={styles.progress} aria-hidden="true"/>;
}

export function ScanLoader(){
  return <div aria-hidden="true" className="grid place-items-center rounded-xl bg-slate-950 py-3 px-5">
    <p className={styles.scan}><span>Scan</span></p>
  </div>;
}

function Pattern(){
  return <>
    {[[46,46],[104,46],[46,104]].map(([x,y])=><g key={x+"-"+y} transform={`translate(${x} ${y})`}>
      <rect width="30" height="30" fill="none" stroke="currentColor" strokeWidth="6"/>
      <rect x="9" y="9" width="12" height="12"/>
    </g>)}
    <path d="M84 43h6v24h6v12H84zM94 43h5v18h-5zM43 84h24v6H43zM73 84h23v24h-6V90H73zM43 94h36v5H43zM102 84h35v6h-35zM102 96h22v6h-16v12h-6zM130 96h7v30h-12v11h-7v-18h12zM84 114h6v16h12v-10h10v17H84z"/>
  </>;
}

export function ScanSuccess(){
  return <svg className="fd-seal text-[var(--ink-muted)]" width="148" height="148" viewBox="0 0 180 180" aria-hidden="true" fill="none">
    <g className={styles.frame} stroke="currentColor" strokeWidth="5">
      <path pathLength="200" strokeDashoffset="10" d="M35 35H145V145H35Z"/>
    </g>
    <g className={styles.code} fill="currentColor">
      <g opacity=".2"><Pattern/></g>
      <g className={styles.ink}><Pattern/></g>
    </g>
    <path className={styles.line} stroke="currentColor" opacity=".72" strokeWidth="5" d="M10 10H170"/>
    <g className={styles.seal} stroke="currentColor" strokeWidth="5">
      <rect x="38" y="38" width="104" height="104" rx="20"/>
      <path className={styles.tick} d="m62 90 19 19 38-40" pathLength="1" strokeDasharray="1" strokeLinecap="round" strokeLinejoin="round"/>
    </g>
  </svg>;
}
