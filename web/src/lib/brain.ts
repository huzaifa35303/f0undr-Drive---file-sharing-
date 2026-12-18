import {formatBytes, type DriveFile, type StorageUsage} from "./format";

export type Doc=Pick<DriveFile,"id"|"name"|"folder_id"|"size_bytes"|"updated_at"|"mime_type"|"sha256">;
export type Folder={id:string;name:string;parent_id:string|null};
export type LinkInfo={id:string;resource_id:string;resource_type:"file"|"folder";expires_at:string|null;protected:number;download_count:number};
export type RecordRow={id:string;kind:"chat"|"memory";payload:string;pinned:number;updated_at:string};
export type Snapshot={files:Doc[];folders:Folder[];usage:StorageUsage;links:LinkInfo[];records:RecordRow[];model:boolean;activity:{action:string;resource_name:string;created_at:string}[]};
export type Message={mode?:"general"|"drive";role:"user"|"assistant";content:string;ids?:string[]};
export type Language="English"|"Urdu"|"Roman Urdu";
export type TextIndex=Record<string,string>;
const groups=[
 ["Finance","invoice","receipt","payment","bill","paid","expense","budget","tax","rupees","salary","cash","pkr","usd","paisa","pese","بل","رسید","اخراجات"],
 ["Education","university","assignment","exam","class","lecture","school","college","study","homework","parhai","تعلیم","پڑھائی"],
 ["Legal","contract","agreement","nda","terms","signature","معاہدہ"],
 ["Design","portfolio","mockup","logo","brand","artwork","illustration","creative","ڈیزائن"],
 ["Identity","passport","cnic","license","شناختی"],
 ["Images","photo","picture","image","png","jpeg","jpg","webp","tasveer","تصویر"],
 ["Travel","flight","ticket","hotel","booking","trip","سفر"],
 ["Work","project","proposal","client","meeting","brief","notes","کام"],
 ["Documents","pdf","docx","document","report","دستاویز"],
 ["Video","mp4","mov","recording","clip","ویڈیو"]
];
const stop=new Set("a an my me the of to show find list and in on give files file for from this that what is how all summarize compare extract please with about where are do have can you i meri mere mera ki ka ke aur dikhao batao mujhe ہے میری کی میں فائل".split(" "));
const words=(s:string)=>Array.from(new Set(s.toLowerCase().match(/[\p{L}\p{M}\d]+/gu)||[])).filter(w=>w.length>1&&!stop.has(w)).map(w=>w.length>4&&/^[a-z]+s$/.test(w)&&!w.endsWith('ss')?w.slice(0,-1):w);
const topics=(tokens:string[])=>groups.filter(g=>g.some(t=>tokens.includes(words(t)[0]))).map(g=>g[0]);
export const risky=(s:string)=>/(?:password|secret|passport|private[ _-]?key|credential|api[ _-]?key|cnic|\.env\b|bank[ _-]?statement|-----BEGIN .*KEY|sk-[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16}|(?:\d[ -]?){15,16}\b)/i.test(s);

export function knowledge(data:Snapshot,index:TextIndex){
  const folders=new Map(data.folders.map(f=>[f.id,f]));
  const paths=new Map<string,string[]>();
  function ancestors(id:string|null){
    const ids:string[]=[];
    while(id && !ids.includes(id)){ids.push(id);id=folders.get(id)?.parent_id??null}
    return ids;
  }
  const exposure=new Map<string,LinkInfo[]>(), hashes=new Map<string,Doc[]>();
  const nodes=data.files.map(file=>{
    const parents=ancestors(file.folder_id);
    paths.set(file.id,parents);
    const path=parents.map(p=>folders.get(p)?.name).reverse().join(" / ");
    const text=index[file.id]||"";
    const tokens=words(file.name+" "+path+" "+text.slice(0,16000));
    const tags=topics(tokens);
    const links=data.links.filter(l=>l.resource_id===file.id||parents.includes(l.resource_id));
    if(links.length)exposure.set(file.id,links);
    if(/^[a-f0-9]{64}$/i.test(file.sha256))hashes.set(file.sha256,[...hashes.get(file.sha256)??[],file]);
    return {file,path,tokens,tags,sensitive:risky(file.name+" "+text),links};
  });
  const duplicates=[...hashes.values()].filter(group=>group.length>1);
  const copies=duplicates.flatMap(group=>group.slice(1));
  const savings=copies.reduce((sum,f)=>sum+f.size_bytes,0);
  const risks=nodes.filter(n=>n.sensitive&&n.links.length);
  const expiring=data.links.filter(l=>l.expires_at&&Date.parse(l.expires_at)<Date.now()+3*86400000);
  function search(q:string,folder:string|null){
    const terms=words(q),concepts=topics(terms);
    const seed=nodes.filter(n=>terms.some(w=>n.tokens.includes(w)));
    // Expand via terms shared across multiple relevant documents, ignoring ubiquitous terms.
    const related=new Map<string,number>();
    if(seed.length>=2&&seed.length<=25)for(const n of seed)for(const word of n.tokens.slice(0,120)){
      if(word.length>3&&!terms.includes(word))related.set(word,(related.get(word)||0)+1);
    }
    return nodes.map(n=>{
      const title=n.file.name.toLowerCase();
      const literal=terms.reduce((v,t)=>v+(title.includes(t)?9:n.tokens.includes(t)?4:0),0);
      const topic=concepts.filter(t=>n.tags.includes(t)).length*2;
      const neighbor=n.tokens.slice(0,120).some(w=>(related.get(w)||0)>=Math.max(2,seed.length*.7));
      const score=literal+topic+(neighbor?1:0);
      return {...n,score:score&&score+(n.file.folder_id===folder?1:0)};
    }).filter(n=>n.score).sort((a,b)=>b.score-a.score);
  }
  function relatedFiles(file:Doc){
    const base=nodes.find(n=>n.file.id===file.id);
    if(!base)return [];
    return nodes.filter(n=>n!==base).map(n=>{
      const tags=n.tags.filter(t=>base.tags.includes(t));
      const matches=words(file.name).filter(w=>w.length>3&&words(n.file.name).includes(w));
      const same=!!file.folder_id&&file.folder_id===n.file.folder_id;
      return {file:n.file,reason:[...matches,...tags,...(same?["same folder"]:[])].join(", "),score:matches.length*3+tags.length+Number(same)};
    }).filter(n=>n.score).sort((a,b)=>b.score-a.score).slice(0,5);
  }
  return {nodes,paths,exposure,duplicates,copies,savings,risks,expiring,search,relatedFiles};
}

export function describe(file:Doc,text:string,question:string){
  const terms=words(question);
  const sentences=text.split(/(?<=[.!?۔])\s+|[\r\n]+/).map(s=>s.trim()).filter(Boolean);
  const chosen=sentences.slice(0,500).map((s,i)=>({s,i,score:terms.filter(w=>s.toLowerCase().includes(w)).length*4+Number(/(?:total|due|invoice|amount|pkr|usd|rs\.|[$€£]|date|deadline)/i.test(s))*2}))
    .sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,3).sort((a,b)=>a.i-b.i);
  return chosen.map(c=>c.s.slice(0,240)).join(" ")||formatBytes(file.size_bytes)+" · "+file.mime_type;
}

export function streamLine(line:string,previous:string){
  if(!line.startsWith("data:"))return previous;
  try{
    const event=JSON.parse(line.slice(5));
    if(event.event==="token"&&typeof event.text==="string")return previous+event.text;
    if(event.event==="done")return event.answer||event.text||previous;
  }catch{}
  return previous;
}
