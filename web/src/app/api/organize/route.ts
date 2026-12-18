import {NextRequest,NextResponse} from "next/server";
import {getRequestUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
import {logActivity} from "@/lib/drive";
import {extname} from "node:path";

type Move={id:string;updated:string;category:string;name:string};
const valid=(s:string)=>typeof s==="string" && !!s.trim() && s===s.trim() && s.length<=220 && !/[\\/:*?"<>|\x00-\x1f]/.test(s) && !s.endsWith(".");
const fail=(error:string)=>NextResponse.json({error},{status:400});
export async function POST(req:NextRequest){
  const user=await getRequestUser(req);
  if(!user)return NextResponse.json({error:"Unauthorized"},{status:401});
  const {items,folderId}: {items:Move[];folderId:string|null}=await req.json();
  if(!Array.isArray(items)||!items.length||items.length>40||items.some(i=>!i||!valid(i.name)||!valid(i.category)||typeof i.id!=="string"||typeof i.updated!=="string"))return fail("Check the proposed names and folder names.");
  const db=await getDb();
  if(folderId!==null && (typeof folderId!=="string" || !await db.queryOne("SELECT id FROM folders WHERE id=? AND owner_id=? AND trashed_at IS NULL",[folderId,user.id])))return fail("Choose a folder you own.");
  const targets=new Set<string>();
  const categories=new Map<string,string>();
  for(const i of items){
    const old=await db.queryOne<{name:string;folder_id:string|null;updated_at:string}>("SELECT name,folder_id,updated_at FROM files WHERE id=? AND owner_id=? AND trashed_at IS NULL",[i.id,user.id]);
    if(!old||old.folder_id!==folderId||old.updated_at!==i.updated)return fail("Files changed. Refresh before organizing.");
    if(extname(old.name)!==extname(i.name))return fail("Keep the original file extensions.");
    const key=(i.category+"/"+i.name).toLowerCase();
    if(targets.has(key))return fail("Two files have the same destination. Edit one name.");
    targets.add(key);
    if(!categories.has(i.category)){
      const exists=await db.queryOne("SELECT id FROM folders WHERE owner_id=? AND COALESCE(parent_id,'')=? AND LOWER(name)=LOWER(?) AND trashed_at IS NULL",[user.id,folderId??"",i.category]);
      if(exists)return fail("Choose a new folder name. "+i.category+" already exists and may be shared.");
      categories.set(i.category,crypto.randomUUID());
    }
  }
  const now=new Date().toISOString();
  for(const [name,id] of categories){
    await db.execute("INSERT INTO folders (id,owner_id,parent_id,name,created_at,updated_at) VALUES (?,?,?,?,?,?)",[id,user.id,folderId,name,now,now]);
  }
  let moved=0;
  for(const i of items){
    const row=await db.queryOne("UPDATE files SET name=?,folder_id=?,updated_at=? WHERE id=? AND owner_id=? AND updated_at=? AND trashed_at IS NULL AND COALESCE(folder_id,'')=? RETURNING id",[i.name,categories.get(i.category),now,i.id,user.id,i.updated,folderId??""]);
    if(row){
      moved++;
      await logActivity(user.id,"organize","file",i.id,i.name,"Moved into "+i.category);
    }
  }
  return NextResponse.json({moved});
}
