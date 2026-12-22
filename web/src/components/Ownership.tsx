import {useEffect,useState} from "react";
import {formatBytes} from "@/lib/format";
import {send} from "./Library";

type Offer={id:string;name:string;sender:string;recipient:string;outgoing:number;size_bytes:number;expires:number};
export function Ownership({refresh}:{refresh:()=>void}){
  const [offers,setOffers]=useState<Offer[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    send({action:"transfers"}).then(setOffers).catch(()=>setMessage("Could not load transfers."));
  },[]);
  async function respond(offer:Offer,accept:boolean){
    if(!confirm(accept?"Accept ownership of "+offer.name+"? It will count against your storage.":"Cancel this file transfer?"))return;
    setBusy(true);
    try{
      await send({action:accept?"acceptTransfer":"cancelTransfer",id:offer.id});
      setOffers(list=>list.filter(o=>o.id!==offer.id));
      setMessage(accept?"File moved into My Drive.":"Transfer canceled.");
      refresh();
    }catch(e){setMessage(String(e))}
    finally{setBusy(false)}
  }
  return <div className="space-y-2">
    <h3 className="font-semibold">Ownership transfers ({offers.length})</h3>
    {offers.map(o=><div key={o.id} className="space-y-2 break-all rounded-lg border border-[var(--line)] p-3">
      <p>{o.name} · {formatBytes(o.size_bytes)} · {o.outgoing?"To "+o.recipient:"From "+o.sender}</p>
      <p>Expires {new Date(Number(o.expires)).toLocaleString()}</p>
      {!o.outgoing&&<button className="mr-4 underline" disabled={busy} onClick={()=>respond(o,true)}>Accept ownership</button>}
      <button disabled={busy} className="underline" onClick={()=>respond(o,false)}>{o.outgoing?"Cancel offer":"Decline"}</button>
    </div>)}
    <p role="status">{message}</p>
  </div>;
}
