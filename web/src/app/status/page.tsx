import { getDb } from "@/lib/db";
import Link from "next/link";
import config from "@/lib/site.json";
const { name, site } = config;

export const revalidate = 120;
export const metadata = {
  title: "Service status",
  description: "Current availability of " + name + " and its database.",
  alternates: { canonical: site + "/status" },
};

async function check() {
  try {
    const db = await getDb();
    return Boolean(await db.queryOne("SELECT 1 AS ready"));
  } catch { return false; }
}

export default async function Status(){
  const healthy = await check();
  return <main className="mx-auto w-full max-w-2xl px-6 py-16">
    <Link className="text-sm underline" href="/">{name}</Link>
    <h1 className="mt-8 text-3xl font-semibold">Service status</h1>
    <p className="my-4 text-sm opacity-75">Checked {new Date().toUTCString()}</p>
    {process.env.DRIVE_MAINTENANCE==="1"&&<p className="my-4 rounded-lg border p-3">Drive maintenance is in progress. File operations are paused.</p>}
    <div className="divide-y divide-current/20 rounded-2xl border border-current/20 px-5">
      <p className="flex justify-between py-5">Web application <strong>Available</strong></p>
      <p className="flex justify-between py-5">Database <strong>{healthy?"Reachable":"Unable to verify"}</strong></p>
    </div>
    <p className="mt-6 text-sm opacity-75">This check covers connectivity. Email delivery and individual sign-ins are checked separately.</p>
    <a className="mt-4 inline-block underline" href="mailto:huzaifa.f0undr@gmail.com">Report an issue</a>
  </main>;
}
