import {randomUUID} from "node:crypto";
import {getDb} from "./db";
import {getUserStorageUsage,logSystemEvent} from "./drive";

const privateFile = `folder_id IS NULL AND trashed_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM share_links WHERE resource_id=files.id)
  AND NOT EXISTS (SELECT 1 FROM item_shares WHERE resource_id=files.id)
  AND NOT EXISTS (SELECT 1 FROM file_descriptions WHERE item_id=files.id)
  AND NOT EXISTS (SELECT 1 FROM drive_notes WHERE item=files.id)
  AND NOT EXISTS (SELECT 1 FROM folders WHERE cover=files.id)`;
const fail=(error:string,status=400)=>Response.json({error},{status});

export async function ownership(uid:string, input:{action:string; id?:unknown; email?:unknown}){
  const db=await getDb();
  const now=Date.now();
  if(input.action==="transfers"){
    const rows=await db.queryAll(`SELECT t.id,f.name,f.size_bytes,t.expires,s.email AS sender,r.email AS recipient,
      CASE WHEN t.sender=? THEN 1 ELSE 0 END AS outgoing
      FROM drive_transfers t JOIN files f ON t.file_id=f.id AND f.owner_id=t.sender AND f.updated_at=t.revision
      JOIN users s ON s.id=t.sender JOIN users r ON r.id=t.recipient
      WHERE (t.recipient=? OR t.sender=?) AND t.expires>? AND f.trashed_at IS NULL ORDER BY t.expires`,[uid,uid,uid,now]);
    return Response.json(rows);
  }
  if(typeof input.id!=="string")return fail("Choose a transfer.");
  if(input.action==="offer"){
    const email=typeof input.email==="string"?input.email.trim().toLowerCase():"";
    const target=await db.queryOne<{id:string}>("SELECT id FROM users WHERE email=? AND verified_email=email AND access_state='active' AND storage_choice IS NOT NULL",[email]);
    if(!target||target.id===uid)return fail("Choose another verified Drive member with active storage.");
    const id=randomUUID();
    const sent=await db.queryOne(`INSERT INTO drive_transfers(id,file_id,sender,recipient,revision,expires)
      SELECT ?,id,owner_id,?,updated_at,? FROM files WHERE owner_id=? AND id=? AND ${privateFile}
      ON CONFLICT(file_id) DO UPDATE SET id=excluded.id,recipient=excluded.recipient,sender=excluded.sender,revision=excluded.revision,expires=excluded.expires
      WHERE drive_transfers.expires<=? OR drive_transfers.revision<>excluded.revision OR drive_transfers.sender<>excluded.sender
      RETURNING id`,[id,target.id,now+86400000,uid,input.id,now]);
    if(!sent)return fail("Choose a private file at the top level of My Drive with no pending transfer, links, comments, cover use or description.",409);
    await logSystemEvent(target.id,"announcement","File ownership offered. Open Dashboard to review.");
    return Response.json({ok:true});
  }
  if(input.action==="cancelTransfer"){
    const removed=await db.queryOne("DELETE FROM drive_transfers WHERE id=? AND (sender=? OR recipient=?) RETURNING id",[input.id,uid,uid]);
    return removed?Response.json({ok:true}):fail("Transfer unavailable.",404);
  }
  if(input.action!=="acceptTransfer")return fail("Invalid action.");
  const offer=await db.queryOne<{file_id:string;sender:string;revision:string}>("SELECT file_id,sender,revision FROM drive_transfers WHERE id=? AND recipient=? AND expires>?",[input.id,uid,now]);
  if(!offer)return fail("Transfer unavailable.",404);
  await getUserStorageUsage(uid);
  const updated=await db.queryOne(`UPDATE files SET owner_id=?,updated_at=?,tags=NULL,color=NULL,is_starred=0
    WHERE id=? AND owner_id=? AND updated_at=? AND ${privateFile}
    AND EXISTS(SELECT 1 FROM drive_transfers WHERE id=? AND recipient=? AND expires>?)
    AND EXISTS(SELECT 1 FROM users WHERE id=? AND access_state='active' AND verified_email=email)
    AND size_bytes <= (SELECT storage_quota_bytes FROM users WHERE id=?)
      - (SELECT COALESCE(SUM(size_bytes),0) FROM files WHERE owner_id=?)
      - (SELECT COALESCE(SUM(bytes),0) FROM drive_vault WHERE owner=?)
    RETURNING id`,[uid,new Date().toISOString(),offer.file_id,offer.sender,offer.revision,input.id,uid,Date.now(),offer.sender,uid,uid,uid]);
  if(!updated)return fail("Check available space. The file may have changed or been shared.",409);
  await db.execute("DELETE FROM drive_transfers WHERE id=?",[input.id]);
  await logSystemEvent(offer.sender,"announcement","File ownership transfer accepted.");
  return Response.json({ok:true});
}
