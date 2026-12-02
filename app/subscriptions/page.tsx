import Link from "next/link";
import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
import { ClientSubscriptionCheckout } from "@/components/subscriptions/client-subscription-checkout";
import { SUBSCRIPTION_PLANS } from "../../src/lib/subscriptions/entitlements";

const features: Record<keyof typeof SUBSCRIPTION_PLANS, string[]> = {
  decouverte: [
    "0 commande de réalisation incluse par période",
    "0 maquette incluse par projet",
    "Maquettes supplémentaires et réalisation payables à l’acte",
    "1 projet actif",
    "1 utilisateur",
    "Diagnostic et dossier de base gratuits",
    "Projets archivés conservés sans limite",
  ],
  essentiel: [
    "2 commandes de réalisation par période payée",
    "2 maquettes incluses pour chaque projet",
    "0 modification incluse par projet",
    "3 projets actifs",
    "1 utilisateur",
    "Jusqu’à 3 clients invités actifs",
    "Bonus initial : 5 000 GDJ",
    "Renouvellement mensuel réussi : 7 500 GDJ de bonus",
    "Délai de grâce : 15 jours",
  ],
  createur: [
    "3 commandes de réalisation par période payée",
    "3 maquettes incluses pour chaque projet",
    "1 modification incluse par projet",
    "6 projets actifs",
    "4 personnes au total",
    "3 espaces de travail",
    "Jusqu’à 5 clients invités actifs",
    "Bonus initial : 15 000 GDJ",
    "Renouvellement mensuel réussi : 22 500 GDJ de bonus",
    "Délai de grâce : 15 jours",
  ],
  organisation: [
    "5 commandes de réalisation par période payée",
    "4 maquettes incluses pour chaque projet",
    "3 modifications incluses par projet",
    "10 projets actifs simultanément",
    "80 000 GDJ correspondant au prix mensuel de l'abonnement",
    "40 000 GDJ de bonus initial",
    "60 000 GDJ crédités après chaque renouvellement mensuel payé (40 000 + 20 000 de fidélité)",
    "Départements et espaces de travail extensibles",
    "Places collaborateurs définies par contrat, avec options de places supplémentaires",
    "Gestion multi-entités / filiales avec administrateurs locaux",
    "Gouvernance centrale du groupe et permissions hiérarchiques",
    "Séparation des données financières et confidentielles",
    "Journal d'audit, validations et bibliothèque documentaire",
    "Délai de grâce Organisation : 20 jours",
  ],
};

const order = ["decouverte", "essentiel", "createur", "organisation"] as const;
const money = (amount: number) => amount === 0 ? "Gratuit" : new Intl.NumberFormat("fr-FR").format(amount) + " FCFA";

export default function SubscriptionPlansPage() {
  return (
    <main style={{ minHeight: "100vh", background: "#0b1024", color: "#f8f5ff", padding: "30px clamp(16px,4vw,48px) 60px" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <AccountWorkspaceNav active="/subscriptions" />
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <Link href="/" style={{ color: "inherit", textDecoration: "none", fontWeight: 800 }}>MerKora GDJ</Link>
          <Link href="/auth" style={{ color: "#e7d4a8", textDecoration: "none", fontSize: 13 }}>Se connecter / créer un compte →</Link>
        </header>
        <section style={{ maxWidth: 760, margin: "70px auto 38px", textAlign: "center" }}>
          <span style={{ color: "#cdb57c", fontSize: 10, fontWeight: 800, letterSpacing: 2 }}>OFFRES MERKORA GDJ</span>
          <h1 style={{ fontSize: "clamp(32px,5vw,52px)", lineHeight: 1.1, margin: "14px 0" }}>Une plateforme. Quatre niveaux d'accompagnement.</h1>
          <p style={{ color: "#c5c7d5", lineHeight: 1.8 }}>Choisis les capacités adaptées à ton activité. Les projets, documents et historiques restent conservés même lorsqu'un abonnement arrive à expiration.</p>
        </section>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,245px),1fr))", gap: 15 }}>
          {order.map((id) => {
            const plan = SUBSCRIPTION_PLANS[id];
            return <article key={id} style={{ border: id === "createur" ? "1px solid #bca56f" : "1px solid rgba(255,255,255,.13)", borderRadius: 18, padding: 21, background: id === "createur" ? "rgba(189,163,103,.09)" : "rgba(255,255,255,.035)", display: "flex", flexDirection: "column" }}>
              {id === "createur" && <span style={{ color: "#d9c18a", fontSize: 9, fontWeight: 800, letterSpacing: 1.3 }}>POUR LES ÉQUIPES CRÉATIVES</span>}
              <h2 style={{ margin: "10px 0 5px", fontSize: 22 }}>{plan.label}</h2>
              <div style={{ margin: "15px 0 4px", fontSize: 28, fontWeight: 800 }}>{money(plan.priceXof.monthly)}<small style={{ fontSize: 11, color: "#b7bbcb", fontWeight: 400 }}>{plan.priceXof.monthly ? " / mois" : ""}</small></div>
              {plan.priceXof.yearly > 0 && <p style={{ margin: "0 0 10px", color: "#c5c7d5", fontSize: 12 }}>{money(plan.priceXof.yearly)} / an</p>}
              {plan.priceXof.monthly === 0 && <p style={{ color: "#c5c7d5", fontSize: 12 }}>Sans frais d'abonnement</p>}
              <div style={{ height: 1, background: "rgba(255,255,255,.13)", margin: "14px 0" }} />
              <ul style={{ paddingLeft: 18, margin: 0, display: "grid", gap: 10, color: "#d6d8e3", fontSize: 12, lineHeight: 1.55 }}>
                {features[id].map((feature) => <li key={feature}>{feature}</li>)}
              </ul>
              <div style={{ marginTop: "auto", paddingTop: 20 }}>
                <Link href="/auth" style={{ display: "block", textAlign: "center", borderRadius: 10, padding: 12, background: id === "createur" ? "#c7ae76" : "rgba(255,255,255,.1)", color: id === "createur" ? "#16182a" : "#f8f5ff", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>Créer mon compte</Link>
              </div>
            </article>;
          })}
        </div>
        <ClientSubscriptionCheckout />
        <section style={{ maxWidth: 900, margin: "24px auto 0", padding: 20, border: "1px solid rgba(255,255,255,.13)", borderRadius: 14, color: "#c5c7d5", fontSize: 12, lineHeight: 1.8 }}>
          <strong style={{ color: "#f8f5ff" }}>À savoir sur les GDJ et les renouvellements</strong>
          <p>Les GDJ sont des crédits commerciaux internes à MerKora, non retirables et non convertibles en espèces. Les équivalents GDJ du prix mensuel sont : Essentiel 10 000 GDJ, Créateur 30 000 GDJ et Organisation 80 000 GDJ. Les bonus de renouvellement mensuel (7 500, 22 500 et 60 000 GDJ) sont attribués uniquement après paiement réussi. Le renouvellement automatique est désactivé par défaut. Le bonus initial est crédité après l'achat, y compris pour une période annuelle ; seul le bonus de fidélité au renouvellement annuel reste désactivé.</p>
          <p>Pour Organisation, les places, entités, départements et espaces supplémentaires suivent les options contractuelles affichées dans le devis. Les services de réalisation, l'hébergement et les domaines sont tarifés dans le catalogue PCTD. Les coûts fournisseurs restent suivis en interne et ne sont pas ajoutés silencieusement à la facture. Le paiement est déclenché uniquement après confirmation explicite du montant par le client dans son espace d'abonnement.</p>
        </section>
        <footer style={{ marginTop: 28, textAlign: "center", color: "#858ba2", fontSize: 11 }}>Les capacités sont soumises aux règles de compte, de sécurité et aux contrats applicables.</footer>
      </div>
    </main>
  );
}
