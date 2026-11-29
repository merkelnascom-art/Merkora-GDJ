"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type WalletResponse = {
  balance?: { available_gdj?: number };
};

function formatGdj(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value);
}

export function WalletBalanceBadge() {
  const [balance, setBalance] = useState<number | null>(null);
  const [visible, setVisible] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch("/api/wallet", { cache: "no-store" })
      .then(async response => {
        if (response.status === 401) return null;
        const body = await response.json().catch(() => ({}));
        if (!response.ok) return { unavailable: true };
        return body as { wallet?: WalletResponse };
      })
      .then(result => {
        if (!active || !result) return;
        setAuthenticated(true);
        if ("wallet" in result && result.wallet?.balance?.available_gdj !== undefined) {
          setBalance(result.wallet.balance.available_gdj);
        }
      })
      .catch(() => {
        if (active) setAuthenticated(true);
      });
    return () => { active = false; };
  }, []);

  if (!authenticated) return null;

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 7, border: "1px solid rgba(220,190,130,.35)", borderRadius: 999, padding: "6px 9px 6px 12px", background: "rgba(17,31,57,.55)", color: "#f7f2e7", whiteSpace: "nowrap" }}>
      <Link href="/account/wallet" style={{ color: "inherit", textDecoration: "none", fontSize: 11, fontWeight: 800 }}>
        {balance === null ? "Portefeuille GDJ" : visible ? `${formatGdj(balance)} GDJ` : "•••• GDJ"}
      </Link>
      {balance !== null && <button type="button" onClick={() => setVisible(value => !value)} aria-label={visible ? "Masquer le solde GDJ" : "Afficher le solde GDJ"} style={{ border: 0, background: "transparent", color: "#dfc58f", padding: "2px 3px", cursor: "pointer", fontSize: 11 }}>{visible ? "◉" : "◎"}</button>}
    </div>
  );
}
