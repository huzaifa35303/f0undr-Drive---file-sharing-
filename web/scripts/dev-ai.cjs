// Optional local companion. Keep the AI server private to this machine.
const path=require("node:path");
const fs=require("node:fs");
const {spawn}=require("node:child_process");
const server=path.resolve(__dirname,"../../../f0undr Ai/server.js");
const port=Number(process.env.DRIVE_AI_PORT||3031);
if(!fs.existsSync(server))throw Error("Expected the f0undr Ai project next to f0undr-drive. Alternatively configure FOUNDR_AI_URL and use pnpm dev.");
const origin="http://127.0.0.1:"+port;
const ai=spawn(process.execPath,[server],{cwd:path.dirname(server),stdio:"inherit",env:{...process.env,HOST:"127.0.0.1",PORT:String(port)}});
let drive;
function stop(){drive?.kill();ai.kill()}
process.on("SIGINT",stop);
process.on("SIGTERM",stop);
ai.once("exit",()=>{if(drive)drive.kill()});
(async()=>{
  for(let i=0;i<60;i++){
    await new Promise(resolve=>setTimeout(resolve,250));
    if(ai.exitCode!==null)throw Error("AI companion stopped");
    const health=await fetch(origin+"/api/health",{signal:AbortSignal.timeout(700)}).then(r=>r.json()).catch(()=>null);
    if(health?.author==="f0undr"&&health?.status==="ok"){
      drive=spawn(process.execPath,[require.resolve("next/dist/bin/next"),"dev","--port","3030"],{stdio:"inherit",env:{...process.env,FOUNDR_AI_URL:origin}});
      drive.once("exit",code=>{process.exitCode=code||0;ai.kill()});
      return;
    }
  }
  throw Error("Local f0undr AI did not start.");
})().catch(err=>{console.error(err.message);stop();process.exitCode=1});
