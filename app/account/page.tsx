import { MerkoraAssistant } from "@/components/assistant/merkora-assistant";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WalletBalanceBadge } from "../../src/components/wallet/wallet-balance-badge";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { signOut } from "@/lib/supabase/auth-actions";
import "./workspace.css";

async function handleSignOut() {
  "use server";
  await signOut();
  redirect("/");
}

const navigation = [
  { label: "Vue d'ensemble", href: "/account", icon: "⌂", active: true },
  { label: "Mes projets", href: "/projects", icon: "▦" },
  { label: "Concevoir un projet", href: "/conversation", icon: "✳" },
  { label: "Catalogue", href: "/catalogue", icon: "▤" },
  { label: "Accompagnement humain", href: "/idp", icon: "◎" },
  { label: "Mes devis", href: "/account/quotes", icon: "▧" },
  { label: "Mes factures", href: "/account/invoices", icon: "▤" },
  { label: "Portefeuille GDJ", href: "/account/wallet", icon: "◉" },
  { label: "Mon organisation", href: "/account/organization", icon: "▥" },
  { label: "Abonnement", href: "/subscriptions", icon: "◇" },
  { label: "Documentation", href: "/docs", icon: "▤" },
  { label: "Demander de l'aide", href: "/account/support", icon: "?" },
  { label: "Paramètres", href: "/account/settings", icon: "⚙" },
];

const workspaces = [
  { title: "Mes projets", description: "Retrouve tes dossiers, reprends leur conception et consulte leur progression.", href: "/projects", action: "Ouvrir mes projets", icon: "▦", tone: "blue" },
  { title: "Concevoir une solution", description: "Explique ton idée avec tes propres mots. Le parcours adapte ses questions à ton besoin.", href: "/conversation", action: "Commencer un diagnostic", icon: "✳", tone: "green" },
  { title: "Catalogue de solutions", description: "Découvre les offres disponibles et configure une solution selon le périmètre proposé.", href: "/catalogue", action: "Explorer le catalogue", icon: "▤", tone: "navy" },
  { title: "Accompagnement humain", description: "Présente ta situation et demande l'accompagnement d'un membre de l'équipe MerKora.", href: "/idp", action: "Demander un accompagnement", icon: "◎", tone: "sky" },
  { title: "Espace Organisation", description: "Gère les espaces, départements, équipes et projets de ton organisation selon tes permissions.", href: "/account/organization", action: "Ouvrir mon organisation", icon: "▥", tone: "navy" },
];

const finances = [
  { title: "Devis", description: "Consulte les propositions tarifaires publiées et prends ta décision.", href: "/account/quotes", icon: "▧" },
  { title: "Factures", description: "Retrouve tes factures, leur état et les possibilités de règlement.", href: "/account/invoices", icon: "▤" },
  { title: "Portefeuille GDJ", description: "Consulte ton solde, tes opérations et tes demandes de recharge.", href: "/account/wallet", icon: "◉" },
  { title: "Abonnement", description: "Consulte ton offre, ses avantages et ses limites.", href: "/subscriptions", icon: "◇" },
];

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");
  const name = context.displayName?.trim() || "Bienvenue";
  const supabase = await getSupabaseServerClient();
  const [dossiers, requests, idp, invoices] = supabase ? await Promise.all([
    supabase.from("user_project_dossiers").select("id", { count: "exact", head: true }).eq("user_id", context.userId),
    supabase.from("client_requests").select("id", { count: "exact", head: true }).eq("user_id", context.userId),
    supabase.from("idp_requests").select("id", { count: "exact", head: true }).eq("client_user_id", context.userId),
    supabase.from("client_invoices").select("id", { count: "exact", head: true }).eq("client_user_id", context.userId),
  ]) : [null, null, null, null];
  const metrics = [
    { label: "Dossiers enregistrés", value: dossiers?.error ? "—" : String(dossiers?.count ?? 0), note: "Sur cet espace cloud" },
    { label: "Demandes projets", value: requests?.error ? "—" : String(requests?.count ?? 0), note: "Parcours de réalisation" },
    { label: "Accompagnements", value: idp?.error ? "—" : String(idp?.count ?? 0), note: "Demandes IDP" },
    { label: "Factures", value: invoices?.error ? "—" : String(invoices?.count ?? 0), note: "Documents émis" },
  ];

  return (
    <main className="mk-account-shell">
      <aside className="mk-account-sidebar">
        <Link className="mk-account-brand" href="/" aria-label="MerKora GDJ, accueil">
          <span className="mk-account-logo">M</span>
          <span><strong>MerKora GDJ</strong><small>ESPACE CLIENT</small></span>
        </Link>
        <p className="mk-account-nav-label">MON ESPACE</p>
        <nav className="mk-account-nav" aria-label="Navigation client">
          {navigation.map((item) => (
            <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined} className={item.active ? "is-active" : ""}>
              <span aria-hidden="true">{item.icon}</span>{item.label}
            </Link>
          ))}
        </nav>
        <div className="mk-account-sidebar-bottom">
          <span className="mk-account-help-icon">✦</span>
          <strong>Besoin d'aide ?</strong>
          <p>Notre équipe peut t'accompagner dans ton parcours.</p>
          <Link href="/idp">Contacter MerKora →</Link>
        </div>
        <form action={handleSignOut} className="mk-account-signout">
          <button type="submit"><span aria-hidden="true">↪</span> Se déconnecter</button>
        </form>
      </aside>

      <section className="mk-account-main">
        <header className="mk-account-topbar">
          <div><span className="mk-account-breadcrumb">ESPACE CLIENT <i>/</i> VUE D'ENSEMBLE</span><p>Ton espace personnel MerKora GDJ</p></div>
          <div className="mk-account-top-actions"><WalletBalanceBadge /><span className="mk-account-avatar">{(context.displayName || context.email || "M").slice(0,1).toUpperCase()}</span></div>
        </header>

        <div className="mk-account-content">
          <section className="mk-account-welcome">
            <div>
              <span className="mk-account-eyebrow"><i /> TON ESPACE, TES PROJETS, TES DÉCISIONS</span>
              <h1>{name}, bienvenue dans ton espace.</h1>
              <p>Retrouve ici tes projets, tes démarches, tes documents et le suivi de tes échanges avec MerKora GDJ.</p>
              <div className="mk-account-welcome-actions">
                <Link href="/conversation" className="mk-account-primary">+ Nouveau projet <span>→</span></Link>
                <Link href="/projects" className="mk-account-secondary">Voir mes projets</Link>
              </div>
            </div>
            <div className="mk-account-welcome-art" aria-hidden="true"><div className="mk-account-orbit orbit-one" /><div className="mk-account-orbit orbit-two" /><div className="mk-account-art-card"><span>✳</span><strong>Une idée devient<br/>une solution.</strong><small>MERKORA GDJ · WORKSPACE</small></div></div>
          </section>

          <section className="mk-account-metrics" aria-label="Résumé de ton activité">
            {metrics.map((metric) => <article key={metric.label}><strong>{metric.value}</strong><span>{metric.label}</span><small>{metric.note}</small></article>)}
          </section>

          <section className="mk-account-section">
            <div className="mk-account-section-heading"><div><span className="mk-account-eyebrow">TES PARCOURS</span><h2>Comment souhaites-tu avancer ?</h2><p>Choisis le parcours adapté à ton besoin. Tu peux revenir à ton espace à tout moment.</p></div></div>
            <div className="mk-account-workspace-grid">
              {workspaces.map((item) => <article className={`mk-account-work-card tone-${item.tone}`} key={item.href}>
                <span className="mk-account-card-icon">{item.icon}</span><span className="mk-account-card-kicker">ESPACE DÉDIÉ</span>
                <h3>{item.title}</h3><p>{item.description}</p><Link href={item.href}>{item.action} <span>→</span></Link>
              </article>)}
            </div>
          </section>

          <section className="mk-account-section">
            <div className="mk-account-section-heading"><div><span className="mk-account-eyebrow">SUIVI & FINANCES</span><h2>Tes documents et opérations</h2><p>Les informations financières sont regroupées dans des espaces dédiés et sécurisés.</p></div></div>
            <div className="mk-account-finance-grid">
              {finances.map((item) => <Link className="mk-account-finance-card" href={item.href} key={item.href}><span>{item.icon}</span><div><strong>{item.title}</strong><p>{item.description}</p></div><b>→</b></Link>)}
            </div>
          </section>

          <section className="mk-account-note"><span>i</span><div><strong>Tu gardes le contrôle de ton projet.</strong><p>Les propositions de l'intelligence artificielle restent des propositions. Les décisions importantes, les validations et les engagements financiers nécessitent ton accord explicite.</p></div></section>
          <footer className="mk-account-footer"><Link href="/" className="mk-account-footer-brand">M <strong>MerKora GDJ</strong></Link><span>L'intelligence pour comprendre. La technologie pour réaliser.</span><span>© {new Date().getFullYear()} MerKora GDJ</span></footer>
        </div>
      </section>
      <MerkoraAssistant />
    </main>
  );
}
