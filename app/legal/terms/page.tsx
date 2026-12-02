import Link from "next/link";

const sections = [
  ["Compte et acceptation", "L'inscription exige une acceptation explicite, non précochée, des conditions et de la politique de confidentialité. La version acceptée et sa date sont enregistrées."],
  ["Projets et propriété", "Tu restes responsable des informations et contenus que tu fournis. Les droits sur les livrables, composants préexistants et licences tierces sont précisés dans le devis ou contrat accepté."],
  ["Devis et commandes", "Une proposition ou maquette n'est pas une commande. Le périmètre, le prix et les conditions sont présentés dans une version de devis. Aucun supplément n'est appliqué sans ton accord explicite."],
  ["Abonnements et GDJ", "Les quotas dépendent de la formule, de la période et de l'état du compte. Les GDJ sont une unité de valeur interne. Les services optionnels sont séparés de l'abonnement."],
  ["Paiements", "Les moyens affichés peuvent inclure FedaPay, FeexPay ou Monniz selon disponibilité. Un paiement n'est confirmé qu'après confirmation fiable du prestataire ou validation administrative prévue."],
  ["Confidentialité", "Les accès sont limités selon les rôles. Les administrateurs ne disposent pas d'un accès général et discrétionnaire aux projets privés. Certains justificatifs financiers doivent être conservés légalement."],
  ["Suppression d'un projet", "Le titulaire sélectionne le projet, confirme une première fois puis saisit exactement CONFIRMER LA SUPPRESSION. Le dossier passe en corbeille 7 jours. Les factures et preuves de paiement restent conservées selon les obligations applicables."],
  ["Fermeture du compte", "La fermeture est distincte de la suppression d'un projet. Elle exige une vérification et une revue des obligations, avec une période de récupération prévue de 30 jours."],
  ["Responsabilités", "Le client garantit ses droits sur les contenus et ses validations. MerKora protège raisonnablement les accès, trace les opérations et exécute le périmètre accepté."],
  ["Assistant IA", "L'assistant informe et guide, mais ne valide pas un devis, un paiement, une commande ou une suppression et ne remplace pas un avis professionnel spécialisé."]
];

export default function TermsPage() {
  return <main style={{ minHeight: "100vh", background: "#f5f7fc", color: "#15213d", padding: "clamp(20px,5vw,64px)" }}>
    <article style={{ maxWidth: 920, margin: "0 auto", background: "white", padding: "clamp(22px,5vw,56px)", borderRadius: 24, boxShadow: "0 20px 60px rgba(25,45,90,.08)" }}>
      <Link href="/" style={{ color: "#1749bd" }}>← Accueil MerKora</Link>
      <p style={{ color: "#1749bd", fontWeight: 700, letterSpacing: ".12em", marginTop: 28 }}>MERKORA GDJ · DOCUMENT OFFICIEL</p>
      <h1 style={{ fontSize: "clamp(2rem,5vw,3.2rem)", lineHeight: 1.1 }}>Conditions et politiques d'utilisation</h1>
      <p>Version 1.0 · 2 décembre 2026</p>
      <p style={{ lineHeight: 1.8 }}>Ces conditions expliquent les droits, responsabilités et parcours d'utilisation de MerKora GDJ. Elles doivent être lues avec la politique de confidentialité. Les coordonnées juridiques de l'exploitant et les mentions obligatoires doivent être complétées avant l'ouverture commerciale.</p>
      {sections.map(([title, body], i) => <section key={title} style={{ borderTop: "1px solid #e7ebf3", padding: "20px 0" }}><h2>{i+1}. {title}</h2><p style={{ lineHeight: 1.8, color: "#52617d" }}>{body}</p></section>)}
      <p style={{ background: "#fff7e8", padding: 16, borderRadius: 12, lineHeight: 1.7 }}>Document de travail destiné à l'intégration produit. Avant production, l'exploitant doit compléter son identité légale, ses coordonnées, la juridiction applicable, les durées réglementaires exactes et faire vérifier le texte par un conseil compétent.</p>
      <Link href="/auth" style={{ color: "#1749bd" }}>Créer un compte →</Link>
    </article>
  </main>;
}
