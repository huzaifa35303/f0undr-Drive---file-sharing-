import {NextRequest} from "next/server";
import {getRequestUser} from "@/lib/auth";
import {getDb} from "@/lib/db";

export async function POST(req:NextRequest){
  const user=await getRequestUser(req);
  if(!user)return Response.json({error:"Sign in again."},{status:401});
  const body=await req.json().catch(()=>null);
  if(!["folder","file"].includes(body?.type)||typeof body.id!=="string"||
    typeof body.description!=="string"||body.description.length>1000||body.description.includes("\0")||
    typeof body.previous!=="string"||body.previous.length>1000||body.previous.includes("\0"))
    return Response.json({error:"Enter up to 1,000 characters."},{status:400});

  const db=await getDb();
  const type=body.type==="file"?"file":"folder";
  const description=body.description.trim();
  const owner=await db.queryOne("SELECT id FROM "+type+"s WHERE id=? AND owner_id=? AND trashed_at IS NULL",[body.id,user.id]);
  if(!owner)return Response.json({error:"This item is unavailable."},{status:404});
  const table=type+"_descriptions";
  const saved=description
    ?await db.queryOne(`INSERT INTO ${table} (item_id,description)
       SELECT id,? FROM ${type}s WHERE id=? AND owner_id=? AND trashed_at IS NULL
       AND COALESCE((SELECT description FROM ${table} WHERE item_id=?),'')=?
       ON CONFLICT(item_id) DO UPDATE SET description=excluded.description WHERE ${table}.description=?
       RETURNING item_id`,[description,body.id,user.id,body.id,body.previous,body.previous])
    :await db.queryOne("DELETE FROM "+table+" WHERE item_id=? AND description=? RETURNING item_id",[body.id,body.previous]);
  if(!saved)return Response.json({error:"The description changed. Refresh Drive before saving again."},{status:409});
  return Response.json({description});
}
