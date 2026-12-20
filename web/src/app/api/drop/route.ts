import {NextRequest} from "next/server";
import {getDb} from "@/lib/db";
import {storeFiles} from "@/lib/store-files";
export async function POST(req:NextRequest){
 const token=req.nextUrl.searchParams.get("token");
 const fail=()=>Response.json({error:"Invalid or expired request, or unsupported file."},{status:400});
 if(!token||!/^[a-f0-9]{64}$/.test(token)||Number(req.headers.get("content-length")||Infinity)>4_000_000)return fail();
 const db=await getDb();
 const available="token=? AND expires>? AND remaining=1 AND EXISTS(SELECT 1 FROM folders f JOIN users u ON u.id=f.owner_id WHERE f.id=drive_requests.folder AND u.id=drive_requests.owner AND f.trashed_at IS NULL AND u.access_state='active')";
 if(!await db.queryOne("SELECT token FROM drive_requests WHERE "+available,[token,Date.now()]))return fail();
 const data=await req.formData().catch(()=>null);
 const file=data?.get("file");
 if(!(file instanceof File)||!file.size||file.size>3900000||!/(\.pdf|\.txt|\.png|\.jpe?g)$/i.test(file.name))return fail();
 const slot=await db.queryOne<{owner:string;folder:string}>("UPDATE drive_requests SET remaining=0 WHERE "+available+" RETURNING owner,folder",[token,Date.now()]);
 if(!slot)return fail();
 const form=new FormData();
 const ext=file.name.split(".").pop()!.toLowerCase();
 const mime=ext==="pdf"?"application/pdf":ext==="txt"?"text/plain":ext==="png"?"image/png":"image/jpeg";
 form.append("folderId",slot.folder);
 form.append("files",new File([file],"Incoming-"+crypto.randomUUID()+"."+ext,{type:mime}));
 const res=await storeFiles({id:slot.owner},form);
 return res.ok?Response.json({ok:true}):fail();
}
