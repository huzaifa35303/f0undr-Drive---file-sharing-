import {useEffect,useRef,useState} from "react";
import {Mic,Square,Volume2} from "lucide-react";
import type {Language} from "@/lib/brain";

type Recognition={
  lang:string;start:()=>void;abort:()=>void;
  onresult:(e:{results:{transcript:string}[][]})=>void;
  onerror:()=>void;onend:()=>void;
};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
export function AssistantVoice({language,answer,onText,notice,disabled}:{language:Language;answer:string;onText:(s:string)=>void;notice:(s:string)=>void;disabled:boolean}){
  const [listening,setListening]=useState(false);
  const [speaking,setSpeaking]=useState(false);
  const active=useRef<Recognition|null>(null);
  useEffect(()=>()=>{active.current?.abort();window.speechSynthesis?.cancel()},[]);
  const lang=language==="Urdu"?"ur-PK":language==="Roman Urdu"?"en-PK":"en-US";
  function listen(){
    if(listening){active.current?.abort();return}
    const w=window as SpeechWindow;
    const Engine=w.SpeechRecognition||w.webkitSpeechRecognition;
    if(!Engine)return notice("Voice input is unavailable in this browser.");
    const engine=new Engine();
    active.current=engine;
    engine.lang=lang;
    engine.onresult=e=>onText(e.results[0][0].transcript);
    engine.onerror=()=>notice("Could not hear you. Check microphone permissions.");
    engine.onend=()=>setListening(false);
    try{engine.start();setListening(true)}catch{notice("Could not start voice input.")}
  }
  function speak(){
    if(!window.speechSynthesis)return notice("Speech playback is unavailable.");
    window.speechSynthesis.cancel();
    if(speaking){setSpeaking(false);return}
    const speech=new SpeechSynthesisUtterance(answer.replace(/[*#|`]/g,""));
    speech.lang=lang;
    speech.onend=speech.onerror=()=>setSpeaking(false);
    setSpeaking(true);window.speechSynthesis.speak(speech);
  }
  return <>
    <button type="button" aria-label={listening?"Stop listening":"Dictate message"} title="Browser voice input" disabled={disabled} onClick={listen}>{listening?<Square size={17}/>:<Mic size={17}/>}</button>
    {answer&&<button type="button" aria-label={speaking?"Stop reading":"Read reply aloud"} disabled={disabled} onClick={speak}>{speaking?<Square size={17}/>:<Volume2 size={17}/>}</button>}
  </>;
}
