import Link from "next/link";
import { adminSignOut } from "@/lib/supabase/admin-auth-actions";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import "./workspace.css";

const groups = [
  { title: "PILOTAGE & CLIENTS", items: [
    { label: "Tableau de bord", href: "/admin", icon: "⌂", active: true },
    { label: "Demandes clients", href: "/admin/requests", icon: "▤", note: "IDP" },
    { label: "Assistance client", href: "/admin/support", icon: "?", note: "MESSAGES" },
    { label: "Fermetures de compte", href: "/admin/account-closures", icon: "⌑" },
    { label: "Organisations", href: "/admin/organizations", icon: "▥" },
    { label: "Abonnements", href: "/admin/subscriptions", icon: "◷" },
  ]},
  { title: "CONCEPTION & TARIFICATION", items: [
    { label: "PCTD · Tarification", href: "/admin/pctd", icon: "₣" },
    { label: "Composer un devis", href: "/admin/pctd/quotes", icon: "▧" },
  ]},
  { title: "OUTILS & CONNEXIONS", items: [
    { label: "Écosystème d’intégrations", href: "/admin/integrations", icon: "⌘" },
  ]},
  { title: "FINANCES & OPÉRATIONS", items: [
    { label: "Factures GDJ", href: "/admin/invoices", icon: "▤" },
    { label: "Portefeuille GDJ", href: "/admin/wallet", icon: "◉" },
    { label: "Recharges à vérifier", href: "/admin/wallet/recharges", icon: "↗" },
    { label: "Lancement des projets", href: "/admin/factory-launch", icon: "⌁" },
  ]},
];

const modules = [
  { title: "Demandes clients", description: "Consulte les demandes transmises, examine les besoins, affecte leur suivi et conserve les notes internes.", href: "/admin/requests", action: "Ouvrir les demandes", icon: "▤", category: "RELATION CLIENT", color: "sky" },
  { title: "Assistance client", description: "Réponds aux conversations écrites envoyées depuis l'espace client, sans les mélanger aux projets IDP ou DRT.", href: "/admin/support", action: "Ouvrir la messagerie", icon: "?", category: "RELATION CLIENT", color: "sky" },
  { title: "Analyse & conception", description: "Retrouve les parcours Catalogue, IDP et DRT. Le dossier doit rester distinct de la tarification et de la réalisation.", href: "/admin/requests", action: "Accéder aux demandes", icon: "✳", category: "DOSSIERS & DIAGNOSTIC", color: "green" },
  { title: "Tarification & devis (PCTD)", description: "Gère le référentiel tarifaire, prépare les calculs et contrôle la publication des devis versionnés.", href: "/admin/pctd", action: "Ouvrir le PCTD", icon: "₣", category: "COMMERCE", color: "navy" },
  { title: "Factures GDJ", description: "Consulte le registre des factures réellement émises, leurs montants, échéances et règlements.", href: "/admin/invoices", action: "Consulter les factures", icon: "▤", category: "COMMERCE & FACTURATION", color: "navy" },
  { title: "Portefeuille GDJ", description: "Consulte les opérations et les crédits. Les validations de recharge restent soumises à un contrôle humain.", href: "/admin/wallet", action: "Gérer les portefeuilles", icon: "◉", category: "FINANCES", color: "green" },
  { title: "Recharges GDJ", description: "Vérifie les références et justificatifs avant toute attribution de crédits au portefeuille d'un client.", href: "/admin/wallet/recharges", action: "Examiner les recharges", icon: "↗", category: "CONTRÔLE FINANCIER", color: "sky" },
  { title: "Fabrique & lancement", description: "Examine les prérequis, les autorisations et le mode de lancement. Aucun lancement externe n'est déclenché depuis ce tableau.", href: "/admin/factory-launch", action: "Voir les lancements", icon: "⌁", category: "PRODUCTION", color: "navy" },
  { title: "Organisations & abonnements", description: "Consulte les règles Organisation, les capacités multi-entités, les places contractuelles et les avantages GDJ.", href: "/admin/organizations", action: "Gérer les règles Organisation", icon: "▥", category: "COMPTES & ABONNEMENTS", color: "sky" },
  { title: "Suivi des abonnements", description: "Surveille les offres, paiements GDJ, périodes de grâce et dossiers nécessitant une décision administrative.", href: "/admin/subscriptions", action: "Examiner les abonnements", icon: "◷", category: "CONTRATS & FIDÉLITÉ", color: "green" },
  { title: "Écosystème d’intégrations", description: "Référence les outils, vérifie les connexions et contrôle explicitement l’activation de l’IA de la Fabrique.", href: "/admin/integrations", action: "Gérer les intégrations", icon: "⌘", category: "OUTILS & SÉCURITÉ", color: "sky" },
];

export default async function AdminWorkspacePage() {
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  const [requestsCount, idpCount, invoicesCount, pendingTopUps, launchesCount, subscriptionsCount, reviewCount] = supabase ? await Promise.all([
    supabase.from("client_requests").select("id", { count: "exact", head: true }),
    supabase.from("idp_requests").select("id", { count: "exact", head: true }),
    supabase.from("client_invoices").select("id", { count: "exact", head: true }),
    supabase.from("gdj_wallet_topup_requests").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
    supabase.from("client_project_launches").select("id", { count: "exact", head: true }),
    supabase.from("client_subscriptions").select("id", { count: "exact", head: true }),
    supabase.from("client_subscriptions").select("id", { count: "exact", head: true }).eq("status", "pending_admin_review"),
  ]) : [null, null, null, null, null, null, null];
  const stats = [
    { label: "Demandes projets", value: requestsCount?.error ? "—" : String(requestsCount?.count ?? 0), note: "Dossiers reçus" },
    { label: "Demandes IDP", value: idpCount?.error ? "—" : String(idpCount?.count ?? 0), note: "Accompagnements" },
    { label: "Factures enregistrées", value: invoicesCount?.error ? "—" : String(invoicesCount?.count ?? 0), note: "Voir le registre des factures" },
    { label: "Recharges à vérifier", value: pendingTopUps?.error ? "—" : String(pendingTopUps?.count ?? 0), note: "Contrôle manuel requis" },
    { label: "Lancements enregistrés", value: launchesCount?.error ? "—" : String(launchesCount?.count ?? 0), note: "Voir le suivi des lancements" },
    { label: "Abonnements", value: subscriptionsCount?.error ? "—" : String(subscriptionsCount?.count ?? 0), note: "Comptes et organisations" },
    { label: "Abonnements à examiner", value: reviewCount?.error ? "—" : String(reviewCount?.count ?? 0), note: "Décision administrative" },
  ];

  return (
    <main className="mk-admin-shell">
      <aside className="mk-admin-sidebar">
        <Link href="/admin" className="mk-admin-brand">
          <span className="mk-admin-logo">M</span>
          <span><strong>MerKora GDJ</strong><small>ADMINISTRATION</small></span>
        </Link>
        <div className="mk-admin-nav-groups">
          {groups.map((group) => <div className="mk-admin-nav-group" key={group.title}>
            <p>{group.title}</p>
            {group.items.map((item) => <Link key={item.href} href={item.href} aria-current={"active" in item && item.active ? "page" : undefined} className={"active" in item && item.active ? "active" : ""}>
              <span>{item.icon}</span>{item.label}{"note" in item && item.note && <small>{item.note}</small>}
            </Link>)}
          </div>)}
        </div>
        <div className="mk-admin-session"><span className="mk-admin-session-dot" /><div><small>SESSION ADMINISTRATEUR</small><strong>{admin.email}</strong></div></div>
        <form action={adminSignOut}><button className="mk-admin-signout" type="submit">↪ Déconnexion</button></form>
      </aside>

      <section className="mk-admin-main">
        <header className="mk-admin-topbar"><div><span>MERKORA GDJ <i>/</i> ADMINISTRATION</span><p>Centre de pilotage de la plateforme</p></div><span className="mk-admin-verified"><i /> Accès administrateur vérifié</span></header>
        <div className="mk-admin-content">
          <section className="mk-admin-hero">
            <div><span className="mk-admin-eyebrow">CENTRE DE COMMANDE · MERKORA GDJ</span><h1>Tout piloter.<br/><em>Au même endroit.</em></h1><p>Supervise les demandes, la conception, les devis, les portefeuilles et la préparation des réalisations depuis ton espace administrateur.</p></div>
            <div className="mk-admin-hero-art" aria-hidden="true"><div className="mk-admin-ring ring-a"/><div className="mk-admin-ring ring-b"/><div className="mk-admin-art-panel"><span>MK</span><strong>ADMIN<br/>WORKSPACE</strong><small>CONTROL · REVIEW · DELIVERY</small></div></div>
          </section>

          <section className="mk-admin-stats" aria-label="Indicateurs en temps réel">
            {stats.map((stat) => <article key={stat.label}><strong>{stat.value}</strong><span>{stat.label}</span><small>{stat.note}</small></article>)}
          </section>

          <section className="mk-admin-overview">
            <div><span className="mk-admin-eyebrow">VUE D'ENSEMBLE</span><h2>Les pôles de ton administration</h2><p>Accède directement aux modules actuellement raccordés à l'environnement de test.</p></div>
            <span className="mk-admin-scope">8 modules présentés</span>
          </section>

          <section className="mk-admin-module-grid">
            {modules.map((item) => <article className={`mk-admin-module tone-${item.color}`} key={item.title}>
              <div className="mk-admin-module-head"><span className="mk-admin-module-icon">{item.icon}</span><span>{item.category}</span></div>
              <h3>{item.title}</h3><p>{item.description}</p>
              <Link href={item.href}>{item.action}<b>→</b></Link>
            </article>)}
          </section>

          <section className="mk-admin-governance"><span>!</span><div><strong>Contrôle avant toute action engageante</strong><p>Un devis doit être vérifié avant publication. Une recharge GDJ doit être contrôlée avant crédit. Un lancement de projet attend les validations, les consentements et les autorisations budgétaires nécessaires.</p></div></section>
          <footer className="mk-admin-footer"><Link href="/" className="mk-admin-footer-brand">M <strong>MerKora GDJ</strong></Link><span>ESPACE ADMINISTRATEUR · ENVIRONNEMENT DE TRAVAIL</span><span>© {new Date().getFullYear()}</span></footer>
        </div>
      </section>
    </main>
  );
}
