import Link from "next/link";
const topics=[
["Comprendre MerKora GDJ","Une plateforme pour transformer une idée ou un problème en solution numérique structurée."],
["Créer un projet avec DRT","Décrire ton besoin, répondre aux questions adaptées, corriger la synthèse et préparer le dossier."],
["Catalogue et métiers","Découvrir les familles de solutions et configurer un projet spécialisé ou hybride."],
["Devis et commande","Comprendre le PCTD, les versions de devis, l'acceptation et le démarrage de réalisation."],
["Abonnements et quotas","Comparer Découverte, Essentiel, Créateur et Organisation et comprendre les droits par période."],
["GDJ et paiements","Comprendre le portefeuille, les recharges, les factures et les confirmations de paiement."],
["Projets et suppressions","Synchroniser, restaurer, archiver ou demander la suppression d'un projet."],
["Compte et sécurité","Gérer tes informations, sessions, confidentialité et fermeture de compte."],
["Organisation et permissions","Gérer les membres, rôles, départements, espaces et continuité du propriétaire."],
["Assistance et réclamations","Contacter l'équipe MerKora par une conversation écrite dédiée."]
];
export default function DocsPage(){return <main style={{minHeight:"100vh",background:"#f5f7fc",color:"#16213d",padding:"clamp(20px,5vw,56px)"}}><div style={{maxWidth:1000,margin:"auto"}}><Link href="/">← Accueil</Link><p style={{color:"#1749bd",fontWeight:700,letterSpacing:".12em",marginTop:28}}>CENTRE D'APPRENTISSAGE</p><h1 style={{fontSize:"clamp(2rem,5vw,3.5rem)"}}>Documentation MerKora GDJ</h1><p>Retrouve les explications des espaces, des parcours, des paiements, des projets et des règles de la plateforme.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:14,marginTop:28}}>{topics.map(([title,desc],i)=><article key={title} style={{background:"white",padding:20,borderRadius:16,border:"1px solid #e5eaf2"}}><small style={{color:"#1749bd"}}>GUIDE {String(i+1).padStart(2,"0")}</small><h2>{title}</h2><p style={{color:"#5b6780",lineHeight:1.6}}>{desc}</p><Link href={i===0?"/legal/terms":i===9?"/account/support":"/account"} style={{color:"#1749bd"}}>Consulter l'espace concerné →</Link></article>)}</div><p style={{marginTop:24}}><Link href="/legal/terms">Lire les conditions et politiques d'utilisation →</Link></p></div></main>}
