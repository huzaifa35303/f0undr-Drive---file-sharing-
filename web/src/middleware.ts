import {NextRequest,NextResponse} from "next/server";

export function middleware(request:NextRequest){
  if(process.env.DRIVE_MAINTENANCE!=="1" || request.nextUrl.pathname==="/api/auth" && request.method==="GET")return NextResponse.next();
  return NextResponse.json({error:"Drive is undergoing maintenance. Please try again shortly."},{status:503,headers:{"Retry-After":"300","Cache-Control":"no-store"}});
}
export const config={matcher:"/api/:path*"};
