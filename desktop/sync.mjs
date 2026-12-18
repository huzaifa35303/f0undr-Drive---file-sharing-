import fs from "node:fs/promises";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {pathToFileURL} from "node:url";

const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const safe=name=>name && !/^[. ]|[. ]$|[\\/:*?"<>|\x00-\x1f]|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name);
const key=name=>name.normalize("NFC").toLowerCase();
const archivePrefix="Drive history - ";

export async function sync({root,origin,token,folder,once=false}){
  const url=new URL(origin);
  if(url.protocol!=="https:" && !(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname)))throw Error("Use HTTPS or localhost");
  if(!token||!folder||!root)throw Error("Set DRIVE_TOKEN, DRIVE_FOLDER_ID and a local directory");
  root=await fs.realpath(root);
  if(root===path.parse(root).root)throw Error("Choose a dedicated sync directory");
  const stateFile=path.join(root,".drive-state.json");
  const lock=await fs.open(path.join(root,".drive-lock"),"wx");
  try{
    async function api(route,opts={}){
      const res=await fetch(url.origin+"/api/"+route,{...opts,headers:{...opts.headers,Authorization:"Bearer "+token},signal:AbortSignal.timeout(120000)});
      if(!res.ok)throw Error("Drive returned "+res.status+" for "+route);
      return res;
    }
    const json=async (...args)=>(await api(...args)).json();
    const user=(await json("auth")).user.id;
    const binding=JSON.stringify([url.origin,user,folder]);
    const state=await fs.readFile(stateFile,"utf8").then(JSON.parse,e=>{if(e.code==="ENOENT")return {binding,entries:{}};throw e});
    if(state.binding!==binding)throw Error("This directory belongs to a different account or Drive folder.");
    async function save(){
      const temp=stateFile+"."+randomUUID();
      await fs.writeFile(temp,JSON.stringify(state),{flag:"wx",mode:0o600});
      await fs.rename(temp,stateFile);
    }
    const post=(route,body,method="POST")=>json(route,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    async function walk(dir,id,seen){
      if(seen.has(id))throw Error("Repeated folder");
      seen.add(id);
      const {folders,files,breadcrumbs}=await json("items?folderId="+encodeURIComponent(id));
      if(!breadcrumbs?.some(b=>b.id===id))throw Error("Drive folder is inaccessible");
      const local=await fs.readdir(dir,{withFileTypes:true});
      const rows=new Map();
      for(const [side,items] of [["local",local],["folder",folders],["file",files]]){
        for(const item of items){
          if(!safe(item.name)||item.name.startsWith(archivePrefix))continue;
          const k=key(item.name);
          const row=rows.get(k)||{name:item.name};
          if(row.name!==item.name||row[side]||item.isSymbolicLink?.()||(side!=="local"&&item.owner_id!==user))row.conflict=true;
          row[side]=item;
          rows.set(k,row);
        }
      }
      for(const {name,local:l,folder:d,file:r,conflict} of rows.values()){
        const p=path.join(dir,name);
        const rel=path.relative(root,p);
        const k=hash(rel);
        const prior=state.entries[k];
        if(conflict||(d&&r)||(l&&(!l.isDirectory()&&!l.isFile()||d&&l.isFile()||r&&l.isDirectory()))){
          console.warn("Skipped ambiguous path",rel);continue;
        }
        if(d||l?.isDirectory()){
          if(!l)await fs.mkdir(p);
          const child=d||(await post("items",{name,parentId:id})).folder;
          await walk(p,child.id,seen);continue;
        }
        if(prior&&(!l||!r)){console.warn("Deletion left unsynced",rel);continue}
        if((l&&(await fs.lstat(p)).size>128*1024**2)||r?.size_bytes>128*1024**2){console.warn("Over 128 MiB",rel);continue}
        const bytes=l?await fs.readFile(p):null;
        const digest=bytes&&hash(bytes);
        const version=r&&[r.id,r.version,r.sha256,r.size_bytes].join(":");
        const localChanged=digest!==prior?.digest;
        const remoteChanged=version!==prior?.version;
        if(!localChanged&&!remoteChanged)continue;
        let next=r;
        let finalHash=digest;
        if(r&&remoteChanged){
          const incoming=Buffer.from(await (await api("files/"+encodeURIComponent(r.id)+"/content")).arrayBuffer());
          finalHash=hash(incoming);
          if(incoming.length!==r.size_bytes||(/^[0-9a-f]{64}$/.test(r.sha256)&&finalHash!==r.sha256))throw Error("Invalid download: "+rel);
          if(bytes&&digest!==finalHash&&localChanged){console.warn("Both copies differ, skipped",rel);continue}
          if(digest!==finalHash){
            const temp=path.join(dir,".drive-"+randomUUID());
            await fs.writeFile(temp,incoming,{flag:"wx"});
            if(bytes){
              const backup=path.join(dir,archivePrefix+randomUUID()+" - "+name);
              if(hash(await fs.readFile(p))!==digest)throw Error("File changed during sync");
              await fs.rename(p,backup);
            }
            await fs.link(temp,p);
            await fs.unlink(temp);
            console.log("Downloaded",rel);
          }
        }else if(bytes){
          const form=new FormData();
          form.append("folderId",id);
          form.append("files",new Blob([bytes]),name);
          next=(await json("files/upload",{method:"POST",body:form})).files[0];
          if(next.sha256!==digest)throw Error("Upload verification failed");
          if(r)await post("items/file/"+encodeURIComponent(r.id),{name:archivePrefix+randomUUID()+" - "+name},"PATCH");
          console.log("Uploaded",rel);
        }
        state.entries[k]={digest:finalHash,version:[next.id,next.version,next.sha256,next.size_bytes].join(":")};
        await save();
      }
    }
    let stop=false;
    const finish=()=>{stop=true};
    process.once("SIGINT",finish);
    try{
      await save();
      do{
        await walk(root,folder,new Set());
        if(once||stop)break;
        for(let i=0;i<30&&!stop;i++)await sleep(1000);
      }while(!stop);
    }finally{process.off("SIGINT",finish)}
  }finally{await lock.close();await fs.unlink(path.join(root,".drive-lock"))}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  sync({root:process.argv[2],origin:process.env.DRIVE_URL||"http://localhost:3030",token:process.env.DRIVE_TOKEN,folder:process.env.DRIVE_FOLDER_ID,once:process.argv.includes("--once")}).catch(e=>{console.error(e.message);process.exitCode=1});
}
