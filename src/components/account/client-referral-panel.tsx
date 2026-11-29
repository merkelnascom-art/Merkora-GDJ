"use client";

import { useEffect, useState } from "react";

type ReferralData = {
  referralCode: string;
  referredBonusGdj: number;
  referrerBonusGdj: number;
  debitGdj: number;
  referralStatus?: string;
  referralMessage?: string;
};

export function ClientReferralPanel() {
  const [data, setData] = useState<ReferralData | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/client/referrals", { cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? "Code de parrainage indisponible.");
        if (active) {
          setData(body as ReferralData);
          if (typeof body.referralMessage === "string" && body.referralMessage) setMessage(body.referralMessage);
        }
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Erreur de chargement."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function applyCode() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/client/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralCode: code }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Ce code n'a pas pu être appliqué.");
      setMessage(String(body.message ?? "Code traité."));
      setCode("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le parrainage est indisponible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ maxWidth: 1080, margin: "20px auto", padding: "clamp(16px,3vw,24px)", border: "1px solid rgba(220,190,130,.24)", borderRadius: 18, background: "rgba(12,17,38,.82)", color: "#f8f5ff" }}>
      <span style={{ color: "#d6b77a", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>AVANTAGES · PARRAINAGE</span>
      <h2 style={{ margin: "8px 0", fontSize: 21 }}>Invite un proche sur MerKora</h2>
      <p style={{ color: "#c2bfd0", fontSize: 12, lineHeight: 1.7 }}>Quand un nouveau client utilise ton code et confirme son adresse e-mail, il reçoit 1 000 GDJ et tu reçois 1 000 GDJ supplémentaires. Ces deux crédits sont offerts : aucun GDJ n'est prélevé sur ton portefeuille.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, margin: "14px 0" }}>
        <div style={{ padding: 13, borderRadius: 10, background: "rgba(255,255,255,.06)" }}><small style={{ color: "#b9b4c9" }}>Ton code personnel</small><strong style={{ display: "block", marginTop: 5, fontSize: 20, letterSpacing: 2 }}>{loading ? "…" : data?.referralCode ?? "—"}</strong></div>
        <div style={{ padding: 13, borderRadius: 10, background: "rgba(255,255,255,.06)" }}><small style={{ color: "#b9b4c9" }}>Récompense de chaque côté</small><strong style={{ display: "block", marginTop: 5, fontSize: 20 }}>1 000 GDJ + 1 000 GDJ</strong></div>
      </div>
      {data?.referralCode && <button type="button" onClick={() => void navigator.clipboard?.writeText(data.referralCode)} style={{ border: "1px solid rgba(255,255,255,.2)", borderRadius: 8, padding: "9px 12px", background: "transparent", color: "#e4c78f", fontSize: 11, fontWeight: 800 }}>Copier mon code</button>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, marginTop: 16 }}>
        <input value={code} onChange={event => setCode(event.target.value.toUpperCase())} maxLength={16} placeholder="Entrer le code d'un parrain" style={{ minWidth: 0, border: "1px solid rgba(255,255,255,.18)", borderRadius: 8, padding: 11, background: "rgba(255,255,255,.06)", color: "#fff", fontSize: 12 }} />
        <button type="button" onClick={() => void applyCode()} disabled={busy || code.trim().length < 8} style={{ border: 0, borderRadius: 8, padding: "10px 14px", background: "#d6b77a", color: "#182038", fontSize: 11, fontWeight: 850 }}>{busy ? "Vérification…" : "Appliquer le code"}</button>
      </div>
      {error && <p role="alert" style={{ color: "#ffb8b0", fontSize: 11 }}>{error}</p>}
      {message && <p role="status" style={{ color: "#a8edce", fontSize: 11 }}>{message}</p>}
    </section>
  );
}
