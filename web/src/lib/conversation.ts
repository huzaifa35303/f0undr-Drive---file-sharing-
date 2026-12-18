import type { Doc, Language, Message } from "./brain";

export function followUp(q:string,history:Message[],files:Doc[]){
  const previous=history.slice().reverse().find(m=>m.role==="assistant"&&m.ids?.length);
  const items=(previous?.ids||[]).map(id=>files.find(f=>f.id===id)).filter((f):f is Doc=>!!f);
  if(!items.length)return [];
  const rank=q.match(/\b(first|second|third|last|1st|2nd|3rd|pehli|doosri)\b/i)?.[1].toLowerCase();
  if(rank){
    const i=["second","2nd","doosri"].includes(rank)?1:["third","3rd"].includes(rank)?2:rank==="last"?items.length-1:0;
    return items[i]?[items[i]]:[];
  }
  if(/\b(largest|biggest|smallest|newest|oldest)\b/i.test(q)&&/\b(one|of them|which|these|those)\b/i.test(q)){
    const date=/newest|oldest/i.test(q);
    const value=(f:Doc)=>date?Date.parse(f.updated_at):f.size_bytes;
    return items.sort((a,b)=>(value(b)-value(a))*(/smallest|oldest/i.test(q)?-1:1)).slice(0,1);
  }
  return /\b(those|them|that file|these|it|both|its|their|iski|inko|inhe)\b|ان کو|اس کا/i.test(q)?items:[];
}

export function conversation(q:string,history:Message[],lang:Language,folder:string,model:boolean){
  const text=q.toLowerCase().trim().replace(/[.!?؟]+$/,"");
  const say=(en:string,ur:string,roman:string)=>lang==="Urdu"?ur:lang==="Roman Urdu"?roman:en;
  if(/^(hi|hey|hello|hello there|hey there|hi there|salam|assalam[ -]?o?[ -]?alaikum|سلام|السلام علیکم)( (f0undr )?ai)?$/.test(text))
    return say("Hi! What would you like to work on today? I can help you explore "+folder+", compare files or plan a cleanup.","سلام! آج میں آپ کی کیا مدد کر سکتا ہوں؟","Salam! Aaj main aap ki kya madad kar sakta hoon?");
  if(/^(how are you|how are you doing|kya haal hai|kaise ho|کیسے ہو)$/.test(text))
    return say("I’m ready to help. How’s your day going?","میں مدد کے لیے تیار ہوں۔ آپ کا دن کیسا رہا؟","Main madad ke liye tayyar hoon. Aap ka din kaisa raha?");
  if(/^(thanks|thank you|thank you so much|shukriya|شکریہ)$/.test(text))
    return say("You’re welcome!","خوش رہیں!","Khush rahein!");
  if(/^(who are you|what can you do|help|madad|مدد)$/.test(text))
    return say("I’m f0undr AI. Try “Find invoices”, then “Which one is newest?” or “Summarize the first one”. I’ll ask before changing anything.","میں f0undr AI ہوں۔ آپ فائلیں تلاش کر سکتے ہیں اور ان کا خلاصہ پڑھ سکتے ہیں۔","Main f0undr AI hoon. Aap files dhoond sakte hain aur unka khulasa parh sakte hain.");
  if(/^(what did i (say|ask)( last)?|what was my last question|repeat my question)$/.test(text)){
    return history.slice().reverse().find(m=>m.role==="user")?.content||"This is your first question in this conversation.";
  }
  if(!model&&/^(tell me a joke|write |explain |why |who is |what is |how do i )/.test(text)&&!/drive|file|storage|folder|share|link/.test(text))
    return say("I’m in local Drive mode. General answers need a connected AI server. I can still search and compare your documents.","عام سوالات کے لیے AI سرور درکار ہے۔","General sawalon ke liye AI server chahiye.");
  return "";
}
