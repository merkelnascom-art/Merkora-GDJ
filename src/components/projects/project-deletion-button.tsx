"use client";
import {useState} from "react";
export function ProjectDeletionButton({projectId,title,onDeleted}:{projectId:string;title:string;onDeleted:()=>void}){
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 async function remove(){
  const first=window.confirm(`Tu vas placer « ${title} » dans la corbeille pendant 7 jours. Le projet sera masqué de tes dossiers actifs. Les factures, paiements et preuves ne seront pas supprimés. Continuer ?`);
  if(!first)return;
  const phrase=window.prompt(`Pour confirmer définitivement cette demande, saisis exactement : CONFIRMER LA SUPPRESSION\n\nProjet : ${title}`);
  if(phrase===null)return;
  if(phrase!=="CONFIRMER LA SUPPRESSION"){setMessage("Phrase incorrecte. Aucune suppression effectuée.");return;}
  setBusy(true);setMessage("");
  try{const response=await fetch("/api/account/projects/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId,confirmation:phrase})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Suppression impossible.");setMessage(data.message);onDeleted();}
  catch(e){setMessage(e instanceof Error?e.message:"Suppression impossible.");}
  finally{setBusy(false);}
 }
 return <div style={{display:"grid",gap:6}}><button type="button" onClick={()=>void remove()} disabled={busy} style={{border:"1px solid #e7b5b5",background:"#fff7f7",color:"#a52b36",borderRadius:10,padding:"9px 12px",cursor:"pointer"}}>{busy?"Traitement…":"Supprimer mon projet"}</button>{message&&<small role="status">{message}</small>}</div>;
}
