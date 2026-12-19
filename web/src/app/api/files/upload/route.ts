import { storeFiles } from "@/lib/store-files";
import { NextRequest, NextResponse } from "next/server";

import { getRequestUser } from "@/lib/auth";
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!user.storageChosen) return Response.json({ error: "Choose storage in Drive before uploading." }, { status: 403 });

  const form = await req.formData().catch(()=>null);
  if (!form) return NextResponse.json({error:"Invalid upload"},{status:400});
  return storeFiles(user,form);
}
