import { getDb } from "@/lib/db";
export async function GET(req: Request) {
  const key = process.env.CONTROL_DIRECTORY_KEY;
  if (!key || req.headers.get("authorization") !== "Bearer " + key) return new Response(null, {status:403});
  const page = Number(new URL(req.url).searchParams.get("page") || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return new Response(null,{status:400});
  const rows = await (await getDb()).queryAll("SELECT id,email,name,access_state AS status,created_at AS created FROM users ORDER BY created_at DESC,id LIMIT 50 OFFSET ?",[(page-1)*50]);
  return Response.json({rows},{headers:{"Cache-Control":"private, no-store"}});
}
