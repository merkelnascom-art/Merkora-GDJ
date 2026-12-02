import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
import { NotificationPreferencesPanel } from "./notification-preferences";
import { PrivacyControls } from "./privacy-controls";
import { FinancialLimitsPanel } from "./financial-limits";
import { SecurityControls } from "./security-controls";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import "./../workspace.css";

export const dynamic = "force-dynamic";

type SettingItem = { label: string; detail: string; href?: string; action?: string; status?: string };
type SettingGroup = { id: string; title: string; description: string; items: SettingItem[] };

const settingGroups: SettingGroup[] = [
  {
    id: "security",
    title: "Connexion et sécurité",
    description: "Protège l'accès à ton compte et aux opérations sensibles.",
    items: [
      { label: "Mot de passe de connexion", detail: "Modifier ou réinitialiser le mot de passe du compte.", href: "/auth", action: "Gérer la connexion" },
      { label: "Code confidentiel du portefeuille", detail: "Créer ou modifier le code à six chiffres qui protège les opérations financières.", href: "/account/wallet/pin", action: "Configurer le code" },
      { label: "Double authentification", detail: "Activer une application TOTP et vérifier le code à chaque nouvelle connexion.", href: "#security-controls", action: "Configurer la double authentification" },
      { label: "Appareils et sessions", detail: "Révoquer les autres sessions ou fermer toutes les sessions du compte.", href: "#security-controls", action: "Gérer les sessions" },
    ],
  },
  {
    id: "wallet",
    title: "Portefeuille et finances",
    description: "Retrouve tes crédits, tes opérations et tes documents financiers.",
    items: [
      { label: "Solde et référence GDJ", detail: "Consulter le solde, le numéro de portefeuille et les mouvements.", href: "/account/wallet", action: "Ouvrir le portefeuille" },
      { label: "Historique des transactions", detail: "Consulter les transferts, paiements, crédits et frais.", href: "/account/wallet", action: "Voir l'historique" },
      { label: "Demandes de recharge", detail: "Suivre les demandes et leurs justificatifs.", href: "/account/wallet", action: "Gérer les recharges" },
      { label: "Factures et reçus", detail: "Retrouver les factures, reçus et états de règlement.", href: "/account/invoices", action: "Voir les factures" },
      { label: "Devis", detail: "Consulter les devis et les décisions enregistrées.", href: "/account/quotes", action: "Voir les devis" },
      { label: "Limites et autorisations", detail: "Définir des plafonds par opération et par jour, contrôlés côté base.", href: "#financial-limits", action: "Définir mes plafonds" },
    ],
  },
  {
    id: "subscription",
    title: "Abonnement et services",
    description: "Gère ton offre MerKora et les capacités associées à ton compte.",
    items: [
      { label: "Mon offre actuelle", detail: "Consulter les avantages, limites et échéances.", href: "/subscriptions", action: "Voir mon abonnement" },
      { label: "Changer de formule", detail: "Comparer Découverte, Essentiel, Créateur et Organisation.", href: "/subscriptions", action: "Comparer les offres" },
      { label: "Renouvellement", detail: "Consulter les options et l'état du renouvellement.", href: "/subscriptions", action: "Gérer l'abonnement" },
      { label: "Espace Organisation", detail: "Gérer les équipes, départements, espaces et permissions.", href: "/account/organization", action: "Ouvrir l'organisation" },
    ],
  },
  {
    id: "privacy",
    title: "Confidentialité et données",
    description: "Garde le contrôle sur tes informations et les accès à ton compte.",
    items: [
      { label: "Mes projets et suppressions", detail: "Choisir un projet précis, demander sa suppression avec double confirmation et retrouver la corbeille pendant 7 jours.", href: "/projects", action: "Gérer mes projets" },
      { label: "Données personnelles", detail: "Consulter les informations du compte et les identités liées.", href: "#privacy-controls", action: "Consulter" },
      { label: "Exporter mes données", detail: "Télécharger une copie JSON des dossiers et informations accessibles.", href: "/api/account/export", action: "Exporter mes données" },
      { label: "Gestion des autorisations", detail: "Consulter les méthodes d’identité associées au compte.", href: "#privacy-controls", action: "Consulter" },
      { label: "Fermeture du compte", detail: "Envoyer une demande examinée par l’équipe, sans suppression automatique.", href: "#privacy-controls", action: "Faire une demande" },
    ],
  },
];

export default async function AccountSettingsPage() {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");

  return (
    <main className="mk-account-settings-page">
      <div className="mk-account-settings-container">
        <AccountWorkspaceNav active="/account/settings" />
        <header className="mk-account-settings-hero">
          <span className="mk-account-settings-kicker">MERKORA GDJ · ESPACE PERSONNEL</span>
          <h1>Paramètres de ton compte</h1>
          <p>Retrouve au même endroit les réglages de ton profil, de ta sécurité, de ton portefeuille, de tes abonnements et de tes préférences.</p>
          <div className="mk-account-settings-identity">
            <span className="mk-account-settings-avatar">{(context.displayName || context.email || "M").slice(0, 1).toUpperCase()}</span>
            <span><strong>{context.displayName?.trim() || "Compte MerKora"}</strong><small>{context.email || "Adresse e-mail non disponible"}</small></span>
            <span className="mk-account-settings-account-state">Compte connecté</span>
          </div>
        </header>

        <section className="mk-account-settings-profile">
          <div><span className="mk-account-settings-section-kicker">PROFIL ET COMPTE</span><h2>Informations du compte</h2><p>Ces informations identifient ton espace personnel.</p></div>
          <div className="mk-account-settings-profile-values">
            <div><span>Nom affiché</span><strong>{context.displayName?.trim() || "Non renseigné"}</strong></div>
            <div><span>Adresse e-mail</span><strong>{context.email || "Non disponible"}</strong></div>
            <div><span>Type d'accès</span><strong>{context.role === "client" ? "Compte client" : "Accès équipe MerKora"}</strong></div>
          </div>
        </section>

        <div className="mk-account-settings-grid">
          {settingGroups.map((group) => (
            <section className="mk-account-setting-card" id={group.id} key={group.id}>
              <div className="mk-account-setting-heading"><h2>{group.title}</h2><p>{group.description}</p></div>
              <div className="mk-account-setting-list">
                {group.items.map((item) => (
                  <article className="mk-account-setting-row" key={item.label}>
                    <div><strong>{item.label}</strong><p>{item.detail}</p></div>
                    {item.href ? (
                      <Link href={item.href} className="mk-account-setting-action">{item.action} <span aria-hidden="true">→</span></Link>
                    ) : (
                      <span className="mk-account-setting-status">{item.status}</span>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        <section className="mk-account-setting-card" id="notifications" style={{ marginTop: 18 }}>
          <div className="mk-account-setting-heading"><h2>Notifications et préférences</h2><p>Enregistre tes préférences par catégorie. Elles sont conservées sur ton compte ; la distribution des alertes par canal sera raccordée séparément.</p></div>
          <NotificationPreferencesPanel />
        </section>

        <section className="mk-account-setting-card" id="security-controls" style={{ marginTop: 18 }}>
          <div className="mk-account-setting-heading"><h2>Sessions et accès</h2><p>Contrôle les sessions ouvertes sur tes autres appareils.</p></div>
          <SecurityControls />
        </section>

        <section className="mk-account-setting-card" id="financial-limits" style={{ marginTop: 18 }}>
          <div className="mk-account-setting-heading"><h2>Limites et autorisations financières</h2><p>Les plafonds définis ici sont appliqués au niveau de la base de données.</p></div>
          <FinancialLimitsPanel />
        </section>

        <section className="mk-account-setting-card" id="privacy-controls" style={{ marginTop: 18 }}>
          <div className="mk-account-setting-heading"><h2>Confidentialité et données personnelles</h2><p>Consulte tes informations, exporte tes données ou demande la fermeture encadrée du compte.</p></div>
          <PrivacyControls />
        </section>
        <section className="mk-account-setting-card" style={{ marginTop: 18 }}>
          <div className="mk-account-setting-heading"><h2>Documentation et assistance</h2><p>Comprends chaque espace de MerKora ou écris directement à notre équipe.</p></div>
          <div className="mk-account-setting-list" style={{ padding: 16, display: "flex", flexWrap: "wrap", gap: 12 }}>
            <Link className="mk-account-setting-action" href="/docs">Consulter la documentation →</Link>
            <Link className="mk-account-setting-action" href="/account/support">Demander de l'aide →</Link>
            <Link className="mk-account-setting-action" href="/legal/terms">Conditions d'utilisation →</Link>
            <Link className="mk-account-setting-action" href="/legal/privacy">Politique de confidentialité →</Link>
          </div>
        </section>
        <section className="mk-account-settings-help">
          <div><strong>Besoin d'un réglage particulier ?</strong><p>Tu peux demander de l'aide à l'équipe MerKora pour les options qui nécessitent une vérification ou une intervention.</p></div>
          <Link href="/idp">Contacter l'équipe MerKora <span aria-hidden="true">→</span></Link>
        </section>
        <footer className="mk-account-settings-footer"><Link href="/account">← Retour à mon espace</Link><span>MerKora GDJ · Tes informations et tes décisions restent sous ton contrôle.</span></footer>
      </div>
    </main>
  );
}
