import {NextRequest,NextResponse} from "next/server";
import {challenge,checkLimit} from "@/lib/verification";
export async function GET(req:NextRequest){
  const purpose=req.nextUrl.searchParams.get("purpose");
  if(purpose!=="auth"&&purpose!=="account-delete"&&purpose!=="password-reset")return NextResponse.json({error:"Unknown challenge"},{status:400});
  const source=req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0];
  if(source&&!await checkLimit("challenge:"+source,100))return NextResponse.json({error:"Too many requests. Try again later."},{status:429});
  return NextResponse.json(await challenge(purpose),{headers:{"Cache-Control":"no-store"}});
}
