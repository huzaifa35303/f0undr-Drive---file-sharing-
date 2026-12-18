import type {DriveFile} from "./format";

export async function extract(file:Pick<DriveFile,'id'|'name'|'size_bytes'>,signal:AbortSignal,local?:File){
  const ext=file.name.split(".").pop()?.toLowerCase()||"";
  if(file.size_bytes>20*1024*1024 || !/^(pdf|docx|pptx|xlsx|png|jpg|jpeg|webp|bmp|txt|md|csv|json|log|tsv|xml)$/.test(ext))throw Error("Unsupported file");
  const res=local ? new Response(local) : await fetch("/api/files/"+file.id+"/content",{signal,cache:"no-store"});
  if(!res.ok)throw Error("Cannot read file");
  if(ext==="pdf"){
    const pdf=await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc="/search-tools/pdf.worker.min.mjs";
    const task=pdf.getDocument({data:await res.arrayBuffer()});
    try{
      const doc=await task.promise;
      const parts=[];
      for(let page=1;page<=doc.numPages;page++){
        signal.throwIfAborted();
        const content=await (await doc.getPage(page)).getTextContent();
        parts.push(content.items.map(i=>"str" in i?i.str:"").join(" "));
      }
      return parts.join(" ");
    }finally{await task.destroy()}
  }
  if(["docx","pptx","xlsx"].includes(ext)){
    const {unzipSync,strFromU8}=await import("fflate");
    let left=32*1024*1024;
    const parts=unzipSync(new Uint8Array(await res.arrayBuffer()),{filter:f=>{
      if(!/^(word\/document|ppt\/slides\/slide\d+|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(f.name))return false;
      if((left-=f.originalSize)<0)throw Error("Document too large");
      return true;
    }});
    return Object.values(parts).map(bytes=>new DOMParser().parseFromString(strFromU8(bytes),"application/xml").documentElement.textContent).join(" ");
  }
  if(/^(png|jpg|jpeg|bmp|webp)$/.test(ext)){
    const {createWorker}=await import("tesseract.js");
    const root=location.origin+"/search-tools";
    const worker=await createWorker("eng",1,{workerPath:root+"/worker.min.js",corePath:root,langPath:root});
    try{signal.throwIfAborted();return (await worker.recognize(await res.blob())).data.text}
    finally{await worker.terminate()}
  }
  return res.text();
}
