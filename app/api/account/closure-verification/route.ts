import {NextResponse,type NextRequest} from "next/server";
import {createHash,randomBytes,randomInt} from "node:crypto";
import {getSupabaseServerClient} from "@/lib/supabase/server";
export const dynamic="force-dynamic";
export async function POST(request:NextRequest){
 const origin=request.headers.get("origin"),host=request.headers.get("host");try{if(!origin||!host||new URL(origin).host!==host)return NextResponse.json({error:"Requête non autorisée."},{status:403});}catch{return NextResponse.json({error:"Requête non autorisée."},{status:403});}
 const supabase=await getSupabaseServerClient();if(!supabase)return NextResponse.json({error:"Service indisponible."},{status:503});
 const {data:{user},error}=await supabase.auth.getUser();if(error||!user)return NextResponse.json({error:"Connecte-toi pour continuer."},{status:401});
 let body:unknown;try{body=await request.json();}catch{return NextResponse.json({error:"Demande invalide."},{status:400});}
 const action=(body as {action?:unknown})?.action;
 if(action==="issue"){
  const code=String(randomInt(0,1000000)).padStart(6,"0"),salt=randomBytes(16).toString("hex");
  const hash=createHash("sha256").update(code+salt).digest("hex");
  const {data:requestId,error:issueError}=await supabase.rpc("merkora_issue_account_closure_code",{p_code_salt:salt,p_code_hash:hash});
  if(issueError||!requestId)return NextResponse.json({error:"Impossible de générer le code de vérification."},{status:502});
  return NextResponse.json({code,expiresInSeconds:600,message:"Code affiché dans ton espace sécurisé. Il expire dans 10 minutes et autorise 5 tentatives."},{headers:{"Cache-Control":"no-store"}});
 }
 if(action==="verify"){
  const code=(body as {code?:unknown}).code;
  if(typeof code!=="string"||!/^\d{6}$/.test(code))return NextResponse.json({error:"Saisis le code à six chiffres."},{status:400});
  const {data:valid,error:verifyError}=await supabase.rpc("merkora_verify_account_closure_code",{p_code:code});
  if(verifyError)return NextResponse.json({error:"La vérification est indisponible."},{status:502});
  if(valid!==true)return NextResponse.json({error:"Code incorrect, expiré ou déjà utilisé. Tu peux demander un nouveau code."},{status:400});
  return NextResponse.json({verified:true,message:"Code vérifié. Tu peux maintenant transmettre ta demande de fermeture."},{headers:{"Cache-Control":"no-store"}});
 }
 return NextResponse.json({error:"Action inconnue."},{status:400});
}
