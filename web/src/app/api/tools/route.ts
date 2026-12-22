import {ownership} from "@/lib/ownership";
import {NextRequest} from "next/server";
import {getRequestUser} from "@/lib/auth";
import {getDb} from "@/lib/db";
import {getFileAccess,getFolderAccess,getUserStorageUsage,logSystemEvent,permanentlyDeleteFolderTree} from "@/lib/drive";
import {deleteBlob} from "@/lib/storage";
import {randomBytes,randomUUID} from "node:crypto";

const fail=(error:string,status=400)=>Response.json({error},{status});
const ok=()=>Response.json({ok:true});
export async function POST(req:NextRequest){
 const user=await getRequestUser(req);
 if(!user?.storageChosen)return fail("Sign in and choose storage.",403);
 const b=await req.json().catch(()=>null);
 if(!b)return fail("Invalid input.");
 const db=await getDb(),uid=user.id,now=new Date().toISOString();
 if(["transfers","offer","cancelTransfer","acceptTransfer"].includes(b.action))return ownership(uid,b);
 const text=typeof b.text==="string"?b.text.trim():"";
 if(text.length>2000||text.includes("\0"))return fail("Text too long or invalid.");
 if(b.action==="announce"||b.action==="trends"){
   if(user.role!=="admin")return fail("Admin only.",403);
   if(b.action==="announce"){
     if(!text||typeof b.to!=="string")return fail("Choose recipients and write a message.");
     const recipients=await db.queryAll<{id:string}>("SELECT id FROM users WHERE id=? OR ?='all'",[b.to,b.to]);
     if(!recipients.length)return fail("User not found.");
     for(const r of recipients)await logSystemEvent(r.id,"announcement","Admin · "+text);
     return ok();
   }
   const day=now.slice(0,10);
   await db.execute("INSERT INTO drive_usage(id,day,bytes) SELECT u.id,?,COALESCE(SUM(f.size_bytes),0)+(SELECT COALESCE(SUM(bytes),0) FROM drive_vault WHERE owner=u.id) FROM users u LEFT JOIN files f ON f.owner_id=u.id GROUP BY u.id ON CONFLICT(id,day) DO UPDATE SET bytes=excluded.bytes",[day]);
   return Response.json(await db.queryAll("SELECT day,SUM(bytes) AS bytes FROM drive_usage GROUP BY day ORDER BY day DESC LIMIT 30"));
 }
 if(b.action==="vault")return Response.json(await db.queryAll("SELECT id,bytes FROM drive_vault WHERE owner=?",[uid]));
 if(b.action==="lock"){
   if(typeof b.payload!=="string"||!b.payload||b.payload.length>3500000)return fail("Vault entry too large.");
   const usage=await getUserStorageUsage(uid);
   if(usage.usedBytes+b.payload.length>usage.quotaBytes)return fail("Storage full.");
   await db.execute("INSERT INTO drive_vault(id,owner,payload,bytes) VALUES(?,?,?,?)",[randomUUID(),uid,b.payload,b.payload.length]);
   return ok();
 }
 if(b.action==="opened"){
   if(typeof b.id!=="string")return fail("Choose a file.");
   await db.execute("INSERT INTO drive_opens(owner,file_id,opened,visits) SELECT owner_id,id,?,1 FROM files WHERE owner_id=? AND id=? AND trashed_at IS NULL ON CONFLICT(owner,file_id) DO UPDATE SET opened=excluded.opened,visits=drive_opens.visits+1",[now,uid,b.id]);
   return ok();
 }
 if(["ticket","tickets","reply"].includes(b.action)){
   const admin=b.action==="reply"||b.admin===true;
   if(admin && user.role!=="admin")return fail("Admin only.",403);
   if(b.action!=="tickets"&&(!text||text.length>1500))return fail("Enter up to 1,500 characters.");
   if(b.action==="ticket"){
     const outstanding=await db.queryOne<{n:number}>("SELECT COUNT(*) AS n FROM drive_tickets WHERE owner=? AND reply IS NULL",[uid]);
     if(Number(outstanding?.n)>=5)return fail("You already have five open requests.",429);
     await db.execute("INSERT INTO drive_tickets(id,owner,message,created) VALUES(?,?,?,?)",[randomUUID(),uid,text,now]);
   }
   if(b.action==="reply"){
     if(typeof b.id!=="string")return fail("Select a request.");
     const ticket=await db.queryOne<{owner:string}>("UPDATE drive_tickets SET reply=? WHERE id=? AND reply IS NULL RETURNING owner",[text,b.id]);
     if(!ticket)return fail("Request already resolved or unavailable.",409);
     await logSystemEvent(ticket.owner,"announcement","An admin replied to your support request. Open Settings and select Privacy.");
   }
   return Response.json(admin
     ? await db.queryAll("SELECT t.*,u.email FROM drive_tickets t JOIN users u ON t.owner=u.id ORDER BY CASE WHEN t.reply IS NULL THEN 0 ELSE 1 END,t.created DESC LIMIT 100")
     : await db.queryAll("SELECT id,message,created,reply FROM drive_tickets WHERE owner=? ORDER BY created DESC LIMIT 50",[uid]));
 }
 if(b.action==="duplicates"){
   const matches=await db.queryAll<{sha256:string}>(`SELECT f.id,f.name,f.size_bytes,f.created_at,f.sha256,d.name AS folder
     FROM files f JOIN (SELECT sha256,size_bytes FROM files WHERE owner_id=? AND trashed_at IS NULL
     AND length(sha256)=64 GROUP BY sha256,size_bytes HAVING COUNT(*)>1) duplicates
     ON f.sha256=duplicates.sha256 AND f.size_bytes=duplicates.size_bytes
     LEFT JOIN folders d ON d.id=f.folder_id AND d.owner_id=f.owner_id
     WHERE f.owner_id=? AND f.trashed_at IS NULL ORDER BY f.size_bytes DESC,f.sha256,f.created_at LIMIT 200`,[uid,uid]);
   return Response.json(matches.filter(row=>/^[a-f0-9]{64}$/i.test(row.sha256)));
 }
 if(b.action==="usage"){
   return Response.json(await db.queryAll(`SELECT CASE
     WHEN trashed_at IS NOT NULL THEN 'Trash'
     WHEN mime_type LIKE 'image/%' THEN 'Images'
     WHEN mime_type LIKE 'video/%' THEN 'Video'
     WHEN mime_type LIKE 'audio/%' THEN 'Audio'
     WHEN mime_type LIKE 'text/%' OR mime_type='application/pdf' OR mime_type LIKE '%document%' THEN 'Documents'
     ELSE 'Other' END AS category, SUM(size_bytes) AS bytes, COUNT(*) AS count
     FROM files WHERE owner_id=? GROUP BY 1 ORDER BY 2 DESC`,[uid]));
 }
 if(b.action==="overview"){
   const links=await db.queryAll("SELECT id,token,views,download_count,last_access,expires_at,resource_type,COALESCE((SELECT name FROM files WHERE id=resource_id),(SELECT name FROM folders WHERE id=resource_id)) AS name FROM share_links WHERE owner_id=? ORDER BY created_at DESC LIMIT 100",[uid]);
   const requests=await db.queryAll("SELECT r.token,f.name,r.remaining,r.expires FROM drive_requests r JOIN folders f ON f.id=r.folder WHERE r.owner=? AND remaining>0 AND expires>?",[uid,Date.now()]);
   const folders=await db.queryAll("SELECT id,name FROM folders WHERE owner_id=? AND trashed_at IS NULL ORDER BY name",[uid]);
   const recent=await db.queryAll("SELECT id,name FROM files WHERE owner_id=? AND trashed_at IS NULL ORDER BY updated_at DESC LIMIT 5",[uid]);
   const frequent=await db.queryAll("SELECT f.id,f.name FROM drive_opens o JOIN files f ON f.id=o.file_id AND f.owner_id=o.owner WHERE o.owner=? AND f.trashed_at IS NULL ORDER BY o.visits DESC,o.opened DESC LIMIT 5",[uid]);
   const pinned=await db.queryAll("SELECT id,name,'file' AS kind FROM files WHERE owner_id=? AND is_starred=1 AND trashed_at IS NULL UNION ALL SELECT id,name,'folder' FROM folders WHERE owner_id=? AND is_starred=1 AND trashed_at IS NULL",[uid,uid]);
   const pref=await db.queryOne<{cleanup:number}>("SELECT cleanup FROM drive_preferences WHERE id=?",[uid]);
   return Response.json({links,requests,folders,recent,frequent,pinned,cleanup:!!pref?.cleanup});
 }
 if(b.action==="maintenance")return maintain(uid);
 if(b.action==="cleanup"){
   await db.execute("INSERT INTO drive_preferences(id,cleanup) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET cleanup=excluded.cleanup",[uid,b.enabled===true?1:0]);
   return ok();
 }
 if(typeof b.id!=="string")return fail("Choose an item.");
 if(b.action==="unlock")return Response.json(await db.queryOne("SELECT payload FROM drive_vault WHERE owner=? AND id=?",[uid,b.id])||null);
 if(b.action==="removeVault"){await db.execute("DELETE FROM drive_vault WHERE owner=? AND id=?",[uid,b.id]);return ok()}
 if(b.action==="revoke"){await db.execute("DELETE FROM drive_requests WHERE owner=? AND token=?",[uid,b.id]);return ok()}
 const folder=b.type==="folder";
 const access=folder?await getFolderAccess(uid,b.id):await getFileAccess(uid,b.id);
 if(!access)return fail("Access denied.",403);
 const table=folder?"folders":"files",kind=folder?"folder":"file";
 const item=await db.queryOne<{owner_id:string;name:string}>("SELECT owner_id,name FROM "+table+" WHERE id=? AND trashed_at IS NULL",[b.id]);
 if(!item)return fail("Unavailable.",404);
 if(b.action==="discussion"){
   if(text){
     await db.execute("INSERT INTO drive_notes(id,kind,item,author,message,created) VALUES(?,?,?,?,?,?)",[randomUUID(),kind,b.id,uid,text,now]);
     const mentions=new Set([item.owner_id]);
     for(const match of text.matchAll(/@([\w.+-]+@[\w.-]+\.[a-z]+)/gi)){
       const target=await db.queryOne<{id:string}>("SELECT id FROM users WHERE email=?",[match[1].toLowerCase()]);
       if(target&&await (folder?getFolderAccess:getFileAccess)(target.id,b.id))mentions.add(target.id);
     }
     for(const recipient of mentions)if(recipient!==uid)await logSystemEvent(recipient,"comment",user.name+" commented on "+item.name);
   }
   return Response.json(await db.queryAll("SELECT n.id,u.name,n.message,n.created FROM drive_notes n JOIN users u ON n.author=u.id WHERE n.kind=? AND n.item=? ORDER BY n.created DESC LIMIT 100",[kind,b.id]));
 }
 if(item.owner_id!==uid)return fail("Owner only.",403);
 if(b.action==="icon"&&folder){
   if(!["folder","team","favorite","project","docs","photos"].includes(text))return fail("Unknown folder icon.");
   await db.execute("UPDATE folders SET icon=? WHERE id=? AND owner_id=?",[text,b.id,uid]);
   return ok();
 }
 if(b.action==="request"&&folder){
   const token=randomBytes(32).toString("hex");
   await db.execute("INSERT INTO drive_requests(token,owner,folder,expires,remaining) VALUES(?,?,?,?,1)",[token,uid,b.id,Date.now()+86400000]);
   return Response.json({token});
 }
 if(b.action==="tags"||b.action==="cover"&&folder){
   if(text.length>150)return fail("Use up to 150 characters.");
   if(b.action==="cover"&&text&&!await db.queryOne("SELECT id FROM files WHERE owner_id=? AND folder_id=? AND id=? AND mime_type LIKE 'image/%' AND trashed_at IS NULL",[uid,b.id,text]))return fail("Select an image in this folder.");
   await db.execute("UPDATE "+table+" SET "+(b.action==="cover"?"cover":"tags")+"=? WHERE id=? AND owner_id=?",[text,b.id,uid]);
   return ok();
 }
 return fail("Unknown action.");
}

async function maintain(id:string){
 const db=await getDb();
 const due=await db.queryOne("UPDATE drive_preferences SET checked=? WHERE id=? AND cleanup=1 AND checked<? RETURNING id",[Date.now(),id,Date.now()-86400000]);
 if(due){
   const cutoff=new Date(Date.now()-30*86400000).toISOString();
   const folders=await db.queryAll<{id:string}>("SELECT id FROM folders WHERE owner_id=? AND trashed_at<?",[id,cutoff]);
   for(const f of folders)if(await db.queryOne("SELECT id FROM folders WHERE id=? AND owner_id=? AND trashed_at<?",[f.id,id,cutoff]))await permanentlyDeleteFolderTree(f.id,id);
   const files=await db.queryAll<{id:string;storage_key:string}>("SELECT id,storage_key FROM files WHERE owner_id=? AND trashed_at<?",[id,cutoff]);
   for(const f of files){
     if(!await db.queryOne("SELECT id FROM files WHERE id=? AND owner_id=? AND trashed_at<?",[f.id,id,cutoff]))continue;
     await deleteBlob(f.storage_key,true);
     for(const t of ["share_links","item_shares"])await db.execute("DELETE FROM "+t+" WHERE resource_type='file' AND resource_id=?",[f.id]);
     await db.execute("DELETE FROM files WHERE id=? AND owner_id=?",[f.id,id]);
   }
 }
 return ok();
}
