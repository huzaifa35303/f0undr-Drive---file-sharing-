import {NextRequest} from "next/server";
import {getRequestUser} from "@/lib/auth";
import {getDb} from "@/lib/db";

export async function POST(req:NextRequest){
  const user=await getRequestUser(req);
  if(!user)return Response.json({error:"Sign in again."},{status:401});
  const body=await req.json().catch(()=>null);
  if(typeof body?.id!=="string"||!["file","folder"].includes(body.type)||!["","blue","teal","amber","rose","purple"].includes(body.color))
    return Response.json({error:"Invalid label."},{status:400});
  const table=body.type==="folder"?"folders":"files";
  const db=await getDb();
  const saved=await db.queryOne("UPDATE "+table+" SET color=? WHERE id=? AND owner_id=? RETURNING id",[body.color||null,body.id,user.id]);
  return Response.json({saved:!!saved},{status:saved?200:403});
}
