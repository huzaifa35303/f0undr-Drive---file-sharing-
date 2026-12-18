const fs = require("node:fs");
const path = require("node:path");
const out = path.resolve(__dirname,"../public/search-tools");
fs.mkdirSync(out,{recursive:true});
function copy(src,dest=path.basename(src)){fs.copyFileSync(src,path.join(out,dest))}
copy(require.resolve("pdfjs-dist/build/pdf.worker.min.mjs"));
const worker=require.resolve("tesseract.js/dist/worker.min.js");
copy(worker);
const core=path.dirname(require.resolve("tesseract.js-core",{paths:[path.dirname(worker)]}));
for(const name of fs.readdirSync(core)) if(name.endsWith(".wasm.js")) copy(path.join(core,name));
copy(path.join(path.dirname(require.resolve("@tesseract.js-data/eng")),"4.0.0_best_int","eng.traineddata.gz"));
