import {useState} from "react";
import {Folder,FolderKanban,FolderHeart,FolderOpen,Users,Images} from "lucide-react";
import {send} from "./Library";

const icons={folder:Folder,project:FolderKanban,favorite:FolderHeart,docs:FolderOpen,team:Users,photos:Images};
export function FolderSymbol({icon}:{icon?:string|null}){
  const Icon=icon&&Object.hasOwn(icons,icon)?icons[icon as keyof typeof icons]:Folder;
  return <Icon size={19} aria-hidden="true" className="shrink-0 text-[var(--accent)]"/>;
}

export function TeamSpace({refresh}:{refresh:()=>void}){
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  async function create(form: HTMLFormElement){
    if(busy)return;
    const values=new FormData(form);
    const name=String(values.get("name")).trim();
    const people=[...new Set(String(values.get("people")).toLowerCase().split(/[,;\s]+/).filter(Boolean))];
    if(!name||!people.length||people.length>12||people.some(email=>!/^\S+@\S+\.\S+$/.test(email))){
      setStatus("Enter a folder name and up to 12 valid email addresses.");return;
    }
    setBusy(true);setStatus("");
    let created=false;
    try{
      const {folder}=await send({name,parentId:null},"/api/items");
      created=true;
      await send({action:"icon",type:"folder",id:folder.id,text:"team"});
      const failures=[];
      for(const email of people){
        try{
          await send({mode:"user",resourceType:"folder",resourceId:folder.id,email,permission:values.get("role")},"/api/shares");
        }catch{failures.push(email)}
      }
      setStatus(failures.length?"Folder created. Open its Share menu to retry for "+failures.join(", "):"Team folder created in My Drive.");
      form.reset();
    }catch{
      setStatus(created?"Folder created. Open its Share menu to finish setup.":"Could not create the folder.");
    }finally{setBusy(false);refresh()}
  }
  return <details className="rounded-lg border border-[var(--line)] p-3">
    <summary className="cursor-pointer font-medium">Create a team workspace</summary>
    <form onSubmit={e=>{e.preventDefault();void create(e.currentTarget)}} className="mt-3 space-y-3">
      <p>This shared folder uses your storage. Members find it in Shared with me. Manage each member from Share.</p>
      <input required name="name" aria-label="Workspace name" maxLength={150} className="block w-full rounded-lg bg-[var(--bg)] p-3" placeholder="Workspace name"/>
      <textarea required name="people" aria-label="Member emails" maxLength={3072} className="block w-full rounded-lg bg-[var(--bg)] p-3" placeholder="Drive member emails, separated by commas"/>
      <select name="role" aria-label="Member access" className="mr-3 rounded-lg bg-[var(--bg)] p-2"><option value="viewer">Viewer</option><option value="editor">Editor</option></select>
      <button disabled={busy} className="rounded-lg border border-[var(--line)] p-2">{busy?"Creating…":"Create and share"}</button>
      <p role="status" className="break-all">{status}</p>
    </form>
  </details>;
}
