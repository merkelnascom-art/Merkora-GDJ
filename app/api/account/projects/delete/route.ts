import { NextResponse,type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function POST(request:NextRequest){
 const origin=request.headers.get("origin"),host=request.headers.get("host");
 try{if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Requête non autorisée."},{status:403});}catch{return NextResponse.json({error:"Requête non autorisée."},{status:403});}
 const supabase=await getSupabaseServerClient();if(!supabase)return NextResponse.json({error:"Service indisponible."},{status:503});
 const {data:{user},error:authError}=await supabase.auth.getUser();if(authError||!user)return NextResponse.json({error:"Connecte-toi pour continuer."},{status:401});
 let body:unknown;try{body=await request.json();}catch{return NextResponse.json({error:"Demande invalide."},{status:400});}
 const input=body as {projectId?:unknown;confirmation?:unknown};
 if(typeof input.projectId!=="string"||!input.projectId.trim()||input.confirmation!=="CONFIRMER LA SUPPRESSION")return NextResponse.json({error:"Sélectionne un projet et saisis exactement CONFIRMER LA SUPPRESSION."},{status:400});
 const {data:dossier,error}=await supabase.from("user_project_dossiers").select("id,title").eq("id",input.projectId).eq("user_id",user.id).is("archived_at",null).maybeSingle();
 if(error)return NextResponse.json({error:"Impossible de vérifier le projet."},{status:502});
 if(!dossier)return NextResponse.json({error:"Projet introuvable, déjà archivé ou non autorisé."},{status:404});
 const {data:links,error:linkError}=await supabase.from("organization_project_links").select("organization_id").eq("project_ref",dossier.id).eq("status","active").limit(10);
 if(linkError)return NextResponse.json({error:"Impossible de vérifier les droits organisationnels."},{status:502});
 if(links?.length){
   const ids=links.map(x=>x.organization_id);
   const {data:owned,error:ownerError}=await supabase.from("organizations").select("id").in("id",ids).eq("owner_user_id",user.id);
   if(ownerError||!owned?.length)return NextResponse.json({error:"Ce projet est lié à une organisation. Seul son propriétaire organisationnel peut demander sa suppression."},{status:403});
 }
 const now=new Date(),purge=new Date(now.getTime()+7*24*60*60*1000).toISOString();
 const {error:updateError}=await supabase.from("user_project_dossiers").update({archived_at:now.toISOString(),deletion_requested_at:now.toISOString(),purge_after:purge}).eq("id",dossier.id).eq("user_id",user.id).is("archived_at",null);
 if(updateError)return NextResponse.json({error:"Le projet n'a pas pu être placé dans la corbeille."},{status:502});
 await supabase.from("user_projects").update({archived_at:now.toISOString(),deletion_requested_at:now.toISOString(),purge_after:purge}).eq("id",dossier.id).eq("user_id",user.id).is("archived_at",null);
 return NextResponse.json({message:"Le projet a été placé dans la corbeille pour 7 jours. Les factures, paiements et preuves associés ne sont pas supprimés.",projectId:dossier.id,purgeAfter:purge});
}
