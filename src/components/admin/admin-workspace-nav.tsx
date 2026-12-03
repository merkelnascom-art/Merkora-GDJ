import Link from "next/link";

const items = [
  ["Tableau de bord", "/admin"],
  ["Organisations", "/admin/organizations"],
  ["Abonnements", "/admin/subscriptions"],
  ["Demandes clients", "/admin/requests"],
  ["Évolutions", "/admin/evolutions"],
  ["Tarifs PCTD", "/admin/pctd"],
  ["Composer un devis", "/admin/pctd/quotes"],
  ["Factures GDJ", "/admin/invoices"],
  ["Portefeuilles GDJ", "/admin/wallet"],
  ["Recharges", "/admin/wallet/recharges"],
  ["Lancement", "/admin/factory-launch"],
  ["Intégrations", "/admin/integrations"],
  ["Historique FeexPay", "/admin/feexpay-history"],
];

export function AdminWorkspaceNav({ active }: { active: string }) {
  return <nav className="mk-shared-subnav mk-admin-subnav" aria-label="Navigation de l'administration">
    {items.map(([label, href]) => <Link key={href} href={href} aria-current={active === href ? "page" : undefined} className={active === href ? "active" : ""}>{label}</Link>)}
  </nav>;
}
