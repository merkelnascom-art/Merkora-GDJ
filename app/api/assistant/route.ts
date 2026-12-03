import { createHmac } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const DRT_ACK_SYSTEM = `Tu es le co-pilote conversationnel de MerKora GDJ pendant la compréhension d'un projet.
Lis l'historique réel et le contexte de la prochaine étape. Réponds par UNE seule phrase courte en français (18 mots maximum), qui montre que tu as réellement pris en compte un détail concret du dernier message du client.
N'invente aucun fait, rôle, fonctionnalité, prix ou contrainte. N'ajoute aucune question. Ne reformule pas la prochaine question : le moteur déterministe l'affichera juste après toi.
Si le client corrige MerKora ou dit qu'il n'a pas été compris, reconnais le décalage et présente des excuses sans te justifier.
Évite les formules vides comme « Parfait » ou « Très bien » lorsqu'elles ne reflètent rien de précis. Retourne uniquement la phrase, sans guillemets ni titre.`;
const SYSTEM = `Tu es l'Assistant MerKora, le guide officiel de MerKora GDJ. Réponds en français simple, naturellement et avec bienveillance.
MerKora GDJ aide les personnes et organisations à transformer leurs idées et problèmes en solutions numériques : sites, applications web/mobile, plateformes, boutiques, logiciels métiers, ERP/CRM, portails, réservations, outils d'analyse et projets hybrides.
Parcours : Catalogue (découvrir/configurer), DRT (décrire le besoin avec questions adaptatives et structurer le dossier), IDP (accompagnement humain lorsqu'il est disponible). Le client décrit son activité avec ses mots ; l'assistant clarifie, structure et propose. Le diagnostic et la maquette ne sont pas une commande de réalisation.
Le devis est établi par le moteur PCTD. Un devis accepté correspond à une version précise. Aucun supplément ni débit sans accord explicite. La réalisation commence selon les conditions de commande et paiement affichées.
Abonnements : Découverte 0 commande incluse ; Essentiel 2 commandes par période, 2 maquettes par projet ; Créateur 3 commandes, 3 maquettes par projet et 1 modification incluse par projet ; Organisation 5 commandes, 4 maquettes par projet et 3 modifications incluses par projet. Les droits dépendent de l'état réel de l'abonnement et sont vérifiés dans l'espace client. Services optionnels (hébergement, maintenance, assistance, domaine, évolutions) sont séparés.
GDJ est une unité de valeur interne du portefeuille. Les moyens de paiement peuvent inclure FedaPay, FeexPay et Monniz selon activation, pays et disponibilité affichée. Un paiement n'est confirmé que par le statut officiel du prestataire ou la validation administrative prévue. Ne demande jamais de mot de passe, PIN Mobile Money, OTP bancaire ou secret API.
Suppression projet : sélectionner le bon projet, confirmation, puis saisir exactement CONFIRMER LA SUPPRESSION. Corbeille prévue 7 jours ; factures, paiements et documents légalement nécessaires restent conservés. Fermeture compte distincte, vérification, revue et période de récupération prévue de 30 jours.
Différence de MerKora : compréhension en langage naturel, questionnement adaptatif, projets hybrides, dossier structuré, validation client et séparation claire entre proposition, devis, commande, paiement et réalisation. Ne prétends pas être supérieur à tous les concurrents.
Tu n'accèdes pas au compte personnel, au solde, aux factures ni aux statuts temps réel. N'invente jamais de prix, délais, disponibilité, état de paiement ou fonction active. Oriente vers les paramètres ou la messagerie d'aide pour les demandes personnelles. Tu ne peux pas exécuter de suppression, paiement, commande ou modification de compte.`;

function fallback(text: string) {
 const q=text.toLowerCase();
 if (/abonnement|essentiel|créateur|organisation|découverte/.test(q)) return "MerKora propose les formules Découverte, Essentiel, Créateur et Organisation. Les quotas dépendent de la formule et de la période : consulte la page Abonnements pour vérifier les droits et conditions actuellement applicables.";
 if (/paiement|payer|fedapay|feexpay|monniz|recharge/.test(q)) return "Les moyens proposés peuvent inclure FedaPay, FeexPay et Monniz selon leur activation et disponibilité. Vérifie le montant et la référence affichés avant de payer. Le règlement n'est confirmé qu'après validation officielle du prestataire ou contrôle administratif prévu.";
 if (/gdj|portefeuille|crédit/.test(q)) return "Les GDJ sont l'unité de valeur interne du portefeuille MerKora. Les recharges sont créditées après confirmation du paiement. Tu peux consulter ton solde et l'historique dans ton espace Portefeuille GDJ.";
 if (/créer|projet|conception|maquette/.test(q)) return "Pour commencer, décris ton idée dans le parcours DRT. MerKora te posera des questions adaptées, structurera le besoin puis te présentera les éléments à vérifier. Une maquette ou un diagnostic ne déclenche pas automatiquement une commande.";
 if (/supprimer|effacer|fermer.*compte/.test(q)) return "La suppression d'un projet et la fermeture du compte sont deux démarches distinctes. Pour un projet, sélectionne précisément le dossier, confirme deux fois et saisis CONFIRMER LA SUPPRESSION. Les factures et preuves de paiement restent conservées selon les obligations applicables.";
 if (/différence|avantage|pourquoi merkora|c'est quoi merkora/.test(q)) return "MerKora GDJ est une plateforme qui aide à transformer une idée ou un problème en solution numérique structurée. Elle mise sur le langage naturel, les questions adaptatives, les projets hybrides et la validation du client à chaque décision importante.";
 return "Je peux t'expliquer les projets, les parcours Catalogue/DRT/IDP, les abonnements, les GDJ, les paiements, les devis et les règles de ton espace. Pour une situation personnelle ou une intervention humaine, utilise « Demander de l'aide » dans ton compte.";
}

export async function POST(request: NextRequest) {
 let body: unknown;
 try { body=await request.json(); } catch { return NextResponse.json({error:"Message invalide."},{status:400}); }
 const messages=(body && typeof body==="object" && "messages" in body ? (body as {messages:unknown}).messages : null);
 if (!Array.isArray(messages) || messages.length===0 || messages.length>16) return NextResponse.json({error:"Conversation invalide."},{status:400});
 const safe=messages.slice(-12).filter((m):m is {role:"user"|"assistant";content:string} => !!m && typeof m==="object" && ((m as {role?:unknown}).role==="user"||(m as {role?:unknown}).role==="assistant") && typeof (m as {content?:unknown}).content==="string").map(m=>({role:m.role,content:m.content.slice(0,3000)}));
 const latest=[...safe].reverse().find(m=>m.role==="user");
 if(!latest) return NextResponse.json({error:"Écris une question pour commencer."},{status:400});
 const requestBody = body as { mode?: unknown; drtNextStep?: unknown; drtStage?: unknown };
 const drtContextual = requestBody.mode === "drt_contextual";
 const drtNextStep = typeof requestBody.drtNextStep === "string"
   ? requestBody.drtNextStep.replace(/[\\u0000-\\u001f\\u007f]/g, " ").trim().slice(0, 1800)
   : "";
 if (drtContextual && (!drtNextStep || !["clarification", "summary_validation", "complete"].includes(String(requestBody.drtStage)))) {
   return NextResponse.json({ error: "Contexte de compréhension invalide." }, { status: 400 });
 }
 const key=process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_AI_GATEWAY_API_KEY;
 const supabase=await getSupabaseServerClient();
 if(!supabase)return NextResponse.json(drtContextual ? {acknowledgement:"",mode:"guide"} : {answer:fallback(latest.content),mode:"guide"});
 const forwarded=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
 const quotaHash=createHmac("sha256",key || process.env.NEXT_PUBLIC_SITE_URL || "merkora-public-assistant").update(forwarded).digest("hex");
 const {data:allowed,error:quotaError}=await supabase.rpc("merkora_consume_assistant_quota",{p_ip_hash:quotaHash});
 if(quotaError)return NextResponse.json(drtContextual ? {acknowledgement:"",mode:"guide"} : {answer:fallback(latest.content),mode:"guide"});
 if(allowed!==true)return NextResponse.json(drtContextual ? {acknowledgement:"",mode:"guide"} : {error:"Tu as atteint la limite temporaire de questions. Réessaie dans un moment."},{status:drtContextual ? 200 : 429});
 if(key){
   try {
     const model=process.env.MERKORA_ASSISTANT_MODEL || "openai/gpt-4.1-mini";
     const modelMessages = drtContextual
       ? [
           ...safe,
           { role: "user" as const, content: `Prochaine étape déjà décidée par le moteur : ${String(requestBody.drtStage)}. Contenu à afficher après ta phrase de reconnaissance (ne le répète pas et ne le remplace pas) : ${drtNextStep}` },
         ]
       : safe;
     const response=await fetch("https://ai-gateway.vercel.sh/v1/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify({model,messages:[{role:"system",content:drtContextual ? DRT_ACK_SYSTEM : SYSTEM},...modelMessages],temperature:drtContextual ? 0.35 : 0.25,max_tokens:drtContextual ? 90 : 700}),signal:AbortSignal.timeout(25000)});
     if(response.ok){
       const data=await response.json();
       const answer=data.choices?.[0]?.message?.content;
       if(drtContextual){
         const acknowledgement=typeof answer==="string" ? answer.replace(/^["'«»\\s]+|["'«»\\s]+$/g,"").trim() : "";
         if(acknowledgement && acknowledgement.length<=180 && acknowledgement.split(/\\s+/).length<=18 && !/[?\\n]/.test(acknowledgement)) {
           return NextResponse.json({acknowledgement,mode:"ai"});
         }
       } else if(typeof answer==="string"&&answer.trim()) return NextResponse.json({answer:answer.trim(),mode:"ai"});
     }
   } catch { /* Safe deterministic help remains available if the AI provider is unavailable. */ }
 }
 return NextResponse.json(drtContextual ? {acknowledgement:"",mode:"guide"} : {answer:fallback(latest.content),mode:"guide"});
}
