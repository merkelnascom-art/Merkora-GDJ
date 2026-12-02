"use client";
import { useState } from "react";
import Link from "next/link";

type Message={role:"user"|"assistant";content:string};
const starters=["Qu'est-ce que MerKora GDJ ?","Comment créer un projet ?","Quels sont les abonnements ?","Comment payer une facture ?","Comment supprimer mon projet ?"];

function AssistantPortrait(){return <img src="/assistant-avatar.svg" alt="Assistante MerKora" style={{width:"100%",height:"100%",objectFit:"cover"}}/>}

function speak(text:string){if(typeof window==="undefined"||!("speechSynthesis" in window))return;window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang="fr-FR";utterance.rate=1;window.speechSynthesis.speak(utterance);}

export function MerkoraAssistant({variant="floating"}:{variant?:"floating"|"inline"}) {
 const [open,setOpen]=useState(variant==="inline");
 const [messages,setMessages]=useState<Message[]>([{role:"assistant",content:"Bonjour ! Je suis l'assistante MerKora. Pose-moi tes questions sur les projets, les abonnements, les GDJ, les paiements ou le fonctionnement de la plateforme."}]);
 const [input,setInput]=useState("");
 const [busy,setBusy]=useState(false);
 async function send(value=input){
  const content=value.trim();if(!content||busy)return;
  const next=[...messages,{role:"user" as const,content}];setMessages(next);setInput("");setBusy(true);
  try{const r=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:next})});const data=await r.json();if(!r.ok)throw new Error(data.error||"Réponse indisponible.");setMessages([...next,{role:"assistant",content:data.answer}]);}
  catch{setMessages([...next,{role:"assistant",content:"Je n'arrive pas à répondre pour le moment. Tu peux réessayer ou écrire à l'équipe MerKora depuis « Demander de l'aide »."}]);}
  finally{setBusy(false);}
 }
 return <div className={variant==="floating"?"mk-assistant-dock":"mk-assistant-inline"}>
  {variant==="floating"&&!open&&<button className="mk-assistant-launcher" onClick={()=>setOpen(true)} aria-label="Ouvrir l'assistant MerKora"><span className="mk-assistant-face"><AssistantPortrait/></span><span>Assistant MerKora</span><i>●</i></button>}
  {(open||variant==="inline")&&<section className="mk-assistant-panel" aria-label="Assistant MerKora">
   <header><span className="mk-assistant-face"><AssistantPortrait/></span><div><strong>Assistant MerKora</strong><small><i/> En ligne · Guide de la plateforme</small></div>{variant==="floating"&&<button onClick={()=>setOpen(false)} aria-label="Fermer">×</button>}</header>
   <div className="mk-assistant-messages" aria-live="polite">{messages.map((m,i)=><div className={m.role==="user"?"mk-assistant-user":"mk-assistant-reply"} key={i}>{m.content}{m.role==="assistant"&&<button type="button" onClick={()=>speak(m.content)} aria-label="Écouter cette réponse" title="Lire à voix haute" style={{display:"block",marginTop:7,border:0,background:"transparent",color:"#174bb5",cursor:"pointer",fontSize:12}}>🔊 Écouter</button>}</div>)}{busy&&<div className="mk-assistant-reply">Je prépare une réponse…</div>}</div>
   {messages.length===1&&<div className="mk-assistant-starters">{starters.map(s=><button key={s} onClick={()=>void send(s)}>{s}</button>)}</div>}
   <form onSubmit={e=>{e.preventDefault();void send();}}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Écris ta question…" maxLength={3000}/><button disabled={busy||!input.trim()} aria-label="Envoyer">➤</button></form>
   <footer><Link href="/account/support">Demander de l'aide à l'équipe</Link><span>·</span><Link href="/docs">Documentation</Link></footer>
  </section>}
 </div>;
}
