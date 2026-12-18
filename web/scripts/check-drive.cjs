// Run real route handlers against disposable SQLite and blobs, without loading .env.local.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const assert=require("node:assert/strict");
const ts=require("typescript");
const {NextRequest}=require("next/server");
const src=path.resolve(__dirname,"../src");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"drive-check-"));
process.chdir(temp);
for(const key of ["DATABASE_URL","S3_BUCKET","SUPABASE_URL","FOUNDR_AI_URL"]) delete process.env[key];
require.extensions[".ts"]=(mod,file)=>{
 const code=fs.readFileSync(file,"utf8").replaceAll('"@/', '"'+src.replaceAll("\\","/")+"/");
 mod._compile(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
};
const origin="http://localhost:3030";
global.fetch=async (url,opts={})=>{
 const req=new NextRequest(url,opts);
 let route=req.nextUrl.pathname.slice(5);
 const params={};
 route=route.replace(/^public\/(.+)$/,(_,token)=>{params.token=token;return "public/[token]"})
 .replace(/^files\/(.+)\/content$/,(_,id)=>{params.id=id;return "files/[id]/content"})
 .replace(/^items\/file\/(.+)$/,(_,id)=>{params.id=id;params.type="file";return "items/[type]/[id]"});
 return require(path.join(src,"app/api",route,"route.ts"))[req.method](req,{params:Promise.resolve(params)});
};
async function main(){
 const {sync}=await import("../../desktop/sync.mjs");
 const db=await require(src+"/lib/db").getDb();
 await db.execute("INSERT INTO users(id,email,name,password_hash,created_at) VALUES (?,?,?,?,?)",["owner","test@example.test","Test","unused",new Date().toISOString()]);
 const {token}=await require(src+"/lib/auth").createSession("owner");
 const call=(p,body,headers={})=>fetch(origin+"/api/"+p,{method:body===undefined?"GET":"POST",headers:{Authorization:"Bearer "+token,...headers},body:Buffer.isBuffer(body)?body:JSON.stringify(body)});
 const chunks="files/chunks?id="+crypto.randomUUID()+"&action=";
 const append=(n)=>call(chunks+"append&offset="+n,Buffer.from("hello"),{"content-length":"5"});
 assert.equal((await append(0)).status,200);
 assert.equal((await append(0)).status,409);
 assert.equal((await (await call(chunks+"status",{})).json()).offset,5);
 assert.equal((await append(5)).status,200);
 const result=await call(chunks+"finish",{name:"test.txt",relativePath:"test.txt",size:10,type:"text/plain"});
 assert.equal(result.status,201);
 const [file]=(await result.json()).files;
 assert.equal(await (await call("files/"+file.id+"/content")).text(),"hellohello");
 const share={mode:"link",resourceType:"file",resourceId:file.id,notify:true,maxDownloads:1};
 assert.equal((await call("shares",{...share,maxDownloads:-1})).status,400);
 const {link}=await (await call("shares",share)).json();
 const publicUrl=origin+"/api/files/"+file.id+"/content?shareToken="+link.token;
 assert.equal((await fetch(publicUrl)).status,403);
 assert.equal((await fetch(origin+"/api/public/"+link.token)).status,200);
 const attempts=await Promise.all([fetch(publicUrl+"&download=1"),fetch(publicUrl+"&download=1")]);
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,410]);
 for(const response of attempts)await response.arrayBuffer();
 const stats=await db.queryOne("SELECT views,download_count FROM share_links WHERE id=?",[link.id]);
 assert.equal(stats.views,1);assert.equal(stats.download_count,1);
 assert.equal((await db.queryAll("SELECT id FROM activity_logs WHERE action LIKE 'link_%'")).length,2);
 const plan={folderId:null,items:[{id:file.id,updated:file.updated_at,category:"Notes",name:"Hello.txt"}]};
 assert.equal((await call("organize",plan)).status,200);
 assert.equal((await call("organize",plan)).status,400);
 const folder=(await db.queryOne("SELECT folder_id FROM files WHERE id=?",[file.id])).folder_id;
 const root=path.join(temp,"local");fs.mkdirSync(root);
 const local=path.join(root,"local.txt");
 fs.writeFileSync(local,"one");
 const run=()=>sync({root,origin,token,folder,once:true});
 await run();await run();
 assert.equal(fs.readFileSync(path.join(root,"Hello.txt"),"utf8"),"hellohello");
 fs.writeFileSync(local,"two");await run();
 const current=await db.queryAll("SELECT id FROM files WHERE name='local.txt'");
 assert.equal(current.length,1);
 assert.equal(await (await call("files/"+current[0].id+"/content")).text(),"two");
 fs.writeFileSync(local,"conflict");await db.execute("UPDATE files SET version=version+1 WHERE id=?",[current[0].id]);await run();
 assert.equal(fs.readFileSync(local,"utf8"),"conflict");
 fs.unlinkSync(local);await run();
 assert.equal((await call("files/"+current[0].id+"/content")).status,200);
 console.log("PASS: resume, bytes, public limits, analytics, alerts, organizer, two-way sync, conflicts and deletion protection");
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{global.__f0undrDriveSqlite?.close();process.chdir(__dirname);fs.rmSync(temp,{recursive:true,force:true})});
