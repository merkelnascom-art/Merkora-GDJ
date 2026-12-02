"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type QuoteLine = { itemId?: string; label?: string; amountXof?: number; amountGdj?: number; status?: string; commercialRole?: string };
type QuoteVersion = {
  id: string; quote_id: string; version_number: number; snapshot: Record<string, unknown>;
  currency: string; total_amount: number; valid_until: string; published_at: string; created_at: string;
};
type QuoteDecision = { id: string; quote_version_id: string; decision: string; message: string; created_at: string };
type QuoteData = { versions: QuoteVersion[]; decisions: QuoteDecision[] };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function moneyGdj(value: number) { return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value) + " GDJ"; }
function moneyXof(value: number) { return new Intl.NumberFormat("fr-FR").format(value) + " FCFA"; }
function journeyLabel(value: unknown) {
  const labels: Record<string, string> = { catalogue: "Catalogue", drt: "Diagnostic / conception", idp: "Demande de projet" };
  return typeof value === "string" ? labels[value] ?? value.toUpperCase() : "Projet MerKora";
}

export function ClientQuotesPanel() {
  const [data, setData] = useState<QuoteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/client/quotes", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de charger les devis.");
      setData(body as QuoteData);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le service de devis est indisponible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function accept(versionId: string) {
    setBusy(versionId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/client/quotes/${versionId}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "" }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "L'acceptation du devis a échoué.");
      setNotice(body.message ?? "Devis accepté et facture créée.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "L'acceptation du devis est indisponible.");
    } finally {
      setBusy("");
    }
  }

  const latestByQuote = new Map<string, QuoteVersion>();
  for (const version of data?.versions ?? []) {
    const existing = latestByQuote.get(version.quote_id);
    if (!existing || version.version_number > existing.version_number) latestByQuote.set(version.quote_id, version);
  }
  const latestVersions = [...latestByQuote.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <section style={{ maxWidth: 1080, margin: "2rem auto", padding: "clamp(16px,3vw,26px)", border: "1px solid rgba(220,190,130,.24)", borderRadius: 22, background: "rgba(12,17,38,.82)", color: "#f8f5ff" }}>
      <div style={{ color: "#d6b77a", fontSize: 10, fontWeight: 800, letterSpacing: 1.7 }}>PCTD · PROPOSITIONS COMMERCIALES</div>
      <h1 style={{ margin: "8px 0", fontSize: "clamp(24px,4vw,34px)" }}>Mes devis</h1>
      <p style={{ color: "#c2bfd0", lineHeight: 1.7, fontSize: 13 }}>Consulte le périmètre et le montant total de chaque proposition. Lorsque tu acceptes un devis valide, MerKora crée automatiquement la facture correspondante. Le paiement de cette facture se fait ensuite en GDJ.</p>
      {error && <p role="alert" style={{ padding: 12, borderRadius: 10, background: "rgba(180,50,50,.14)", color: "#ffb8b0", fontSize: 12 }}>{error}</p>}
      {notice && <p role="status" style={{ padding: 12, borderRadius: 10, background: "rgba(40,140,100,.14)", color: "#a8edce", fontSize: 12 }}>{notice} <Link href="/account/invoices" style={{ color: "#a8edce", fontWeight: 800 }}>Voir mes factures →</Link></p>}
      {loading && <p style={{ color: "#b9b4c9" }}>Chargement des devis…</p>}
      {!loading && latestVersions.length === 0 && <div style={{ padding: 22, border: "1px dashed rgba(255,255,255,.2)", borderRadius: 14, color: "#b9b4c9" }}>Aucun devis publié pour ton compte.</div>}
      <div style={{ display: "grid", gap: 14 }}>
        {latestVersions.map(version => {
          const snapshot = record(version.snapshot);
          const quote = record(snapshot.quote ?? snapshot);
          const lines = Array.isArray(quote.lines) ? quote.lines as QuoteLine[] : [];
          const totalXof = Number(quote.customerTotalXof ?? version.total_amount);
          const totalGdj = Number(quote.customerTotalGdj ?? totalXof * 4);
          const decision = data?.decisions.find(item => item.quote_version_id === version.id);
          const accepted = decision?.decision === "accepted";
          const canAccept = quote.customerCanAccept === true && version.valid_until >= new Date().toISOString().slice(0, 10) && !decision;
          return (
            <article key={version.id} style={{ padding: 17, border: "1px solid rgba(255,255,255,.12)", borderRadius: 16, background: "rgba(255,255,255,.035)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ color: "#d6b77a", fontSize: 10, fontWeight: 800 }}>DEVIS · VERSION {version.version_number}</div>
                  <h2 style={{ margin: "6px 0", fontSize: 18 }}>{journeyLabel(quote.journey)} · {String(quote.quoteId ?? version.quote_id).slice(0, 24)}</h2>
                  <div style={{ color: "#aaa5ba", fontSize: 11 }}>Valable jusqu'au {new Date(version.valid_until).toLocaleDateString("fr-FR")}</div>
                </div>
                <span style={{ padding: "6px 10px", borderRadius: 99, background: accepted ? "rgba(40,140,100,.18)" : "rgba(214,183,122,.12)", color: accepted ? "#a8edce" : "#e4c78f", fontSize: 10, fontWeight: 800 }}>{accepted ? "ACCEPTÉ" : decision ? decision.decision.toUpperCase() : "À CONSULTER"}</span>
              </div>
              {lines.length > 0 && <div style={{ display: "grid", gap: 7, margin: "15px 0" }}>
                {lines.map((line, index) => <div key={line.itemId ?? index} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,.08)", fontSize: 12 }}>
                  <span style={{ color: "#c2bfd0" }}>{line.label ?? "Prestation"}{line.status === "included" ? " · inclus" : ""}</span>
                  <strong style={{ whiteSpace: "nowrap" }}>{line.amountXof ? moneyXof(Number(line.amountXof)) : line.status === "included" ? "Inclus" : "—"}</strong>
                </div>)}
              </div>}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, margin: "15px 0", padding: 13, borderRadius: 12, background: "rgba(0,0,0,.16)" }}>
                <div><div style={{ color: "#aaa5ba", fontSize: 10 }}>Montant réel du projet</div><strong style={{ display: "block", marginTop: 5, color: "#e4c78f" }}>{moneyXof(totalXof)}</strong></div>
                <div><div style={{ color: "#aaa5ba", fontSize: 10 }}>Débit portefeuille GDJ</div><strong style={{ display: "block", marginTop: 5 }}>{moneyGdj(totalGdj)}</strong></div>
              </div>
              {accepted && <div style={{ color: "#a8edce", fontSize: 12 }}>Ton accord est enregistré. La facture correspondante est disponible dans <Link href="/account/invoices" style={{ color: "#a8edce", fontWeight: 800 }}>Mes factures</Link>.</div>}
              {!accepted && decision && <p style={{ color: "#c2bfd0", fontSize: 12 }}>Ta réponse a été enregistrée. Une nouvelle version sera nécessaire pour modifier cette décision.</p>}
              {canAccept && <button type="button" disabled={busy === version.id} onClick={() => void accept(version.id)} style={buttonStyle}>{busy === version.id ? "Acceptation…" : "Accepter ce devis et générer ma facture"}</button>}
              {!canAccept && !decision && <p style={{ color: "#ffcc9d", fontSize: 12 }}>Cette version est expirée ou nécessite encore une vérification. Elle ne peut pas être acceptée.</p>}
            </article>
          );
        })}
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} style={{ ...buttonStyle, marginTop: 16, background: "transparent", border: "1px solid rgba(255,255,255,.2)", color: "#e8e4f2" }}>Actualiser les devis</button>
    </section>
  );
}

const buttonStyle = { border: 0, borderRadius: 10, padding: "12px 16px", background: "linear-gradient(135deg,#d8b87d,#a8874f)", color: "#182033", fontWeight: 800, cursor: "pointer" as const, fontSize: 12 };
