"use client";

import Link from "next/link";

const items = [
  ["Vue d'ensemble", "/account"],
  ["Mes projets", "/projects"],
  ["Concevoir", "/conversation"],
  ["Catalogue", "/catalogue"],
  ["Accompagnement", "/idp"],
  ["Devis", "/account/quotes"],
  ["Évolutions", "/account/evolutions"],
  ["Factures", "/account/invoices"],
  ["Portefeuille GDJ", "/account/wallet"],
  ["Mon organisation", "/account/organization"],
  ["Abonnement", "/subscriptions"],
  ["Paramètres", "/account/settings"],
];

export function AccountWorkspaceNav({ active }: { active: string }) {
  return <nav className="mk-shared-subnav" aria-label="Navigation de l'espace client">
    {items.map(([label, href]) => <Link key={href} href={href} aria-current={active === href ? "page" : undefined} className={active === href ? "active" : ""}>{label}</Link>)}
  </nav>;
}
