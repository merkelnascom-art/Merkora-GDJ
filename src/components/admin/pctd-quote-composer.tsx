"use client";

import { useState } from "react";

type RequestRow = {
  id: string;
  user_email: string;
  project_id: string;
  project_title: string;
  payload: Record<string, unknown>;
  admin_status: string;
  created_at: string;
};
type QuoteLine = { itemId: string; label: string; amountXof: number; amountGdj: number; status: string; reason?: string };
type QuoteResult = {
  status?: string;
  quote_version_id?: string;
  version_number?: number;
  quote?: {
    status: "ready" | "provisional";
    customerCanAccept: boolean;
    totalXof: number;
    externalCostsXof: number;
    customerTotalXof: number;
    totalGdj: number;
    customerTotalGdj: number;
    lines: QuoteLine[];
    reviewReasons: { itemId: string; code: string; message: string }[];
  };
};

const example = [
  {
    id: "admin-dashboard",
    billingKey: "admin-dashboard",
    label: "Tableau de bord administrateur",
    domainId: "education",
    capabilityId: "admin-dashboard",
    moduleId: "admin-dashboard",
    billingTreatment: "billable",
    commercialRole: "module",
    tariffRuleId: "tariff-admin-dashboard",
    quantity: 1,
    complexity: "standard"
  }
];

const money = (value: number) => new Intl.NumberFormat("fr-FR").format(value);

export function PctdQuoteComposer({ requests }: { requests: RequestRow[] }) {
  const [selected, setSelected] = useState("");
  const [journeys, setJourneys] = useState<Record<string, string>>({});
  const [modes, setModes] = useState<Record<string, string>>({});
  const [scopes, setScopes] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, QuoteResult>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function initialScope(request: RequestRow) {
    const payload = request.payload ?? {};
    const scope = Array.isArray(payload.pctdScopeItems) ? payload.pctdScopeItems : example;
    return JSON.stringify(scope, null, 2);
  }

  async function calculate(request: RequestRow) {
    setBusy(request.id);
    setError("");
    setNotice("");
    try {
      let items: unknown;
      try { items = JSON.parse(scopes[request.id] ?? initialScope(request)); }
      catch { throw new Error("Le périmètre doit être un JSON valide."); }
      const response = await fetch("/api/admin/pctd/quotes/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: request.id,
          journey: journeys[request.id] ?? "drt",
          commercialMode: modes[request.id] ?? "custom_modular",
          items,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Le calcul du devis a échoué.");
      setResults(current => ({ ...current, [request.id]: body as QuoteResult }));
      setNotice("Calcul PCTD enregistré comme brouillon versionné.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de calculer ce devis.");
    } finally {
      setBusy("");
    }
  }

  async function publish(request: RequestRow) {
    const result = results[request.id];
    const versionId = result?.quote_version_id;
    if (!versionId) return;
    setBusy(request.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/pctd/quotes/${versionId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La publication du devis a échoué.");
      setResults(current => ({ ...current, [request.id]: { ...result, status: "published", quote_version_id: String(body.quote_version_id ?? versionId) } }));
      setNotice("Devis publié. Le client peut maintenant le consulter et l'accepter.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de publier ce devis.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section style={{ display: "grid", gap: 14 }}>
      {error && <p role="alert" style={{ padding: 12, background: "#fff0ed", color: "#a33a2b", borderRadius: 9, fontSize: 12 }}>{error}</p>}
      {notice && <p role="status" style={{ padding: 12, background: "#e7f5ef", color: "#176b58", borderRadius: 9, fontSize: 12 }}>{notice}</p>}
      {requests.length === 0 && <div style={{ padding: 22, background: "#fff", border: "1px dashed #ccd9dc", borderRadius: 14, color: "#70848b" }}>Aucune demande client en attente de devis.</div>}
      {requests.map(request => {
        const result = results[request.id];
        const quote = result?.quote;
        const isPublished = result?.status === "published";
        const journey = journeys[request.id] ?? "drt";
        const mode = modes[request.id] ?? "custom_modular";
        return (
          <article key={request.id} style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ color: "#168263", fontSize: 10, fontWeight: 800 }}>DEMANDE · {request.project_id}</div>
                <h2 style={{ margin: "6px 0", fontSize: 18, color: "#173642" }}>{request.project_title}</h2>
                <div style={{ color: "#70848b", fontSize: 11 }}>{request.user_email} · {new Date(request.created_at).toLocaleDateString("fr-FR")}</div>
              </div>
              <span style={{ padding: "6px 10px", borderRadius: 99, background: "#e7f2ee", color: "#176b58", fontSize: 10, fontWeight: 800 }}>{request.admin_status}</span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginTop: 16 }}>
              <label style={labelStyle}>Parcours
                <select value={journey} onChange={e => setJourneys(v => ({ ...v, [request.id]: e.target.value }))} style={inputStyle}>
                  <option value="drt">Diagnostic / DRT</option><option value="idp">Demande IDP</option><option value="catalogue">Catalogue</option>
                </select>
              </label>
              <label style={labelStyle}>Mode commercial
                <select value={mode} onChange={e => setModes(v => ({ ...v, [request.id]: e.target.value }))} style={inputStyle}>
                  <option value="custom_modular">Sur mesure modulaire</option><option value="packaged_product">Produit packagé</option><option value="standalone_service">Prestation autonome</option><option value="external_costs">Coûts externes seuls</option>
                </select>
              </label>
            </div>

            <label style={{ ...labelStyle, marginTop: 14 }}>Périmètre fonctionnel structuré (JSON)
              <textarea rows={10} spellCheck={false} value={scopes[request.id] ?? initialScope(request)} onChange={e => setScopes(v => ({ ...v, [request.id]: e.target.value }))} style={{ ...inputStyle, fontFamily: "monospace", resize: "vertical" }} />
            </label>
            <p style={{ color: "#70848b", fontSize: 10, lineHeight: 1.6 }}>Chaque ligne identifie une capacité, son domaine, son module, son traitement commercial et la clé du tarif administré. Le navigateur ne transmet aucun prix : le PCTD récupère les tarifs actifs côté serveur. Le périmètre doit être relu et adapté au dossier réel avant calcul.</p>
            <button type="button" disabled={busy === request.id || isPublished} onClick={() => void calculate(request)} style={primaryButton}>{busy === request.id ? "Calcul en cours…" : "Calculer avec le PCTD"}</button>

            {quote && <div style={{ marginTop: 16, padding: 14, borderRadius: 12, background: "#f5f8f8", border: "1px solid #e1e9e9" }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <strong style={{ color: "#173642" }}>Résultat du calcul · {quote.status === "ready" ? "Prêt" : "Provisoire"}</strong>
                <span style={{ color: "#70848b", fontSize: 10 }}>Version {result?.version_number ?? "—"}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, margin: "12px 0" }}>
                <div><small style={{ color: "#70848b" }}>Total client GDJ</small><strong style={{ display: "block", color: "#176b58", fontSize: 20 }}>{money(quote.customerTotalGdj)} GDJ</strong></div>
                <div><small style={{ color: "#70848b" }}>Équivalent FCFA</small><strong style={{ display: "block", color: "#173642", fontSize: 20 }}>{money(quote.customerTotalXof)} FCFA</strong></div>
                <div><small style={{ color: "#70848b" }}>Coûts externes inclus</small><strong style={{ display: "block", color: "#173642", fontSize: 16 }}>{money(quote.externalCostsXof)} FCFA</strong></div>
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {quote.lines.map(line => <div key={line.itemId} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "7px 0", borderBottom: "1px solid #e2e9e9", fontSize: 11 }}>
                  <span style={{ color: "#526b74" }}>{line.label} · {line.status}</span><strong style={{ color: "#173642", whiteSpace: "nowrap" }}>{money(line.amountXof)} FCFA</strong>
                </div>)}
              </div>
              {quote.reviewReasons.length > 0 && <div style={{ marginTop: 12, padding: 10, background: "#fff5e8", borderRadius: 9, color: "#8a5b1b", fontSize: 11 }}>
                <strong>Vérifications nécessaires</strong>
                {quote.reviewReasons.map((reason, index) => <div key={reason.itemId + index} style={{ marginTop: 5 }}>{reason.itemId} · {reason.message}</div>)}
              </div>}
              {quote.customerCanAccept && !isPublished && <button type="button" disabled={busy === request.id} onClick={() => void publish(request)} style={{ ...primaryButton, marginTop: 12, background: "#173f57" }}>{busy === request.id ? "Publication…" : "Publier le devis au client"}</button>}
              {!quote.customerCanAccept && <p style={{ marginTop: 10, color: "#a15b21", fontSize: 11 }}>Ce devis reste provisoire. Corrige les éléments signalés avant publication.</p>}
              {isPublished && <p style={{ marginTop: 10, color: "#176b58", fontSize: 11, fontWeight: 800 }}>Version publiée et accessible au client.</p>}
            </div>}
          </article>
        );
      })}
    </section>
  );
}

const labelStyle = { display: "grid", gap: 6, color: "#526b74", fontSize: 11, fontWeight: 700 as const };
const inputStyle = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #d8e2e5", borderRadius: 9, padding: "10px 11px", color: "#173642", background: "#fff", fontSize: 12 };
const primaryButton = { border: 0, borderRadius: 9, padding: "11px 16px", background: "#176b58", color: "#fff", fontWeight: 800, cursor: "pointer" as const, fontSize: 12 };
