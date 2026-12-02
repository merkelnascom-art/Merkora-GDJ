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
  autoQuotePublished?: boolean;
  autoQuoteVersion?: number;
  autoQuoteTotalGdj?: number;
};
type TariffOption = {
  id: string;
  ruleKey: string;
  label: string;
  capabilityId: string;
  domainIds: string[];
  moduleIds?: string[];
  billingMode: "fixed" | "variable" | "included" | "manual_review";
  unitPriceXof: number;
  unitLabel: string;
  complexityMultipliers: Record<string, number>;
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
    subscriptionCoverage?: { planId: string; projectOrderLimit: number; projectOrdersUsed: number; projectCreationCreditXof: number; coveredLineCount: number };
  };
};

const emptyScope: unknown[] = [];

const money = (value: number) => new Intl.NumberFormat("fr-FR").format(value);
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

export function PctdQuoteComposer({ requests, tariffs }: { requests: RequestRow[]; tariffs: TariffOption[] }) {
  const [journeys, setJourneys] = useState<Record<string, string>>({});
  const [modes, setModes] = useState<Record<string, string>>({});
  const [scopes, setScopes] = useState<Record<string, string>>({});
  const [selectedTariffs, setSelectedTariffs] = useState<Record<string, string>>({});
  const [complexities, setComplexities] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, QuoteResult>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function initialScope(request: RequestRow) {
    const payload = request.payload ?? {};
    const scope = Array.isArray(payload.pctdScopeItems) ? payload.pctdScopeItems : emptyScope;
    return JSON.stringify(scope, null, 2);
  }

  function addTariff(request: RequestRow) {
    const tariff = tariffs.find((entry) => entry.id === selectedTariffs[request.id]);
    if (!tariff) {
      setError("Sélectionne une prestation du catalogue PCTD.");
      return;
    }
    try {
      const parsed = JSON.parse(scopes[request.id] ?? initialScope(request));
      if (!Array.isArray(parsed)) throw new Error("Le périmètre doit être une liste JSON.");
      const mode = modes[request.id] ?? (request.payload?.isEvolutionRequest === true ? "standalone_service" : "custom_modular");
      const role = mode === "packaged_product" ? "package"
        : mode === "standalone_service" ? "standalone_service"
        : mode === "external_costs" ? "external_cost" : "module";
      if (role === "package" && parsed.some((entry) => entry?.commercialRole === "package" && entry?.billingTreatment === "billable")) {
        throw new Error("Un produit packagé ne peut avoir qu'une seule ligne de prix global.");
      }
      const complexity = complexities[request.id] ?? "standard";
      const next = {
        id: `${tariff.ruleKey}-${parsed.length + 1}`,
        label: tariff.label,
        domainId: tariff.domainIds[0] ?? "general",
        capabilityId: tariff.capabilityId,
        billingKey: tariff.capabilityId,
        ...(tariff.moduleIds?.[0] ? { moduleId: tariff.moduleIds[0] } : {}),
        billingTreatment: tariff.unitPriceXof === 0 || tariff.billingMode === "included" ? "included"
          : tariff.billingMode === "manual_review" ? "manual_review" : "billable",
        commercialRole: role,
        tariffRuleId: tariff.id,
        quantity: 1,
        complexity,
      };
      setScopes((current) => ({ ...current, [request.id]: JSON.stringify([...parsed, next], null, 2) }));
      setError("");
      setNotice(`${tariff.label} ajouté au périmètre. Le montant sera calculé côté serveur.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible d'ajouter cette prestation.");
    }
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
        const mode = modes[request.id] ?? (request.payload?.isEvolutionRequest === true ? "standalone_service" : "custom_modular");
        const approval = asRecord(request.payload?.designApproval);
        const dossier = asRecord(request.payload?.projectDossier);
        const proposal = asRecord(dossier?.proposal);
        const productProfile = asRecord(proposal?.productProfile);
        const workspace = asRecord(dossier?.workspaces);
        const visualModel = asRecord(dossier?.visualModel);
        const components = Array.isArray(proposal?.components)
          ? proposal.components.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item))
          : [];
        const roles = Array.isArray(workspace?.roles)
          ? workspace.roles.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item))
          : [];
        const unresolved = Array.isArray(proposal?.unresolvedPoints)
          ? proposal.unresolvedPoints.filter((item): item is string => typeof item === "string")
          : [];
        let hasScopeItems = false;
        try {
          const parsedScope: unknown = JSON.parse(scopes[request.id] ?? initialScope(request));
          hasScopeItems = Array.isArray(parsedScope) && parsedScope.length > 0;
        } catch { hasScopeItems = false; }
        return (
          <article key={request.id} style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ color: "#168263", fontSize: 10, fontWeight: 800 }}>{request.payload?.isEvolutionRequest === true ? "ÉVOLUTION DE PROJET" : "DEMANDE"} · {request.project_id}</div>
                <h2 style={{ margin: "6px 0", fontSize: 18, color: "#173642" }}>{request.project_title}</h2>
                <div style={{ color: "#70848b", fontSize: 11 }}>{request.user_email} · {new Date(request.created_at).toLocaleDateString("fr-FR")}</div>
              </div>
              <span style={{ padding: "6px 10px", borderRadius: 99, background: "#e7f2ee", color: "#176b58", fontSize: 10, fontWeight: 800 }}>{request.admin_status}</span>
            </div>

            {request.autoQuotePublished && (
              <div role="status" style={{ marginTop: 14, padding: 14, borderRadius: 11, border: "1px solid #b8dfce", background: "#f1faf5", color: "#176b58" }}>
                <strong style={{ fontSize: 12 }}>Devis automatique publié · version {request.autoQuoteVersion ?? "—"}</strong>
                <p style={{ margin: "6px 0 0", fontSize: 11 }}>Le moteur a relié les choix validés aux tarifs actifs et a publié le devis. Total client : {money(request.autoQuoteTotalGdj ?? 0)} GDJ. Aucune composition manuelle supplémentaire n'est requise.</p>
              </div>
            )}

            {approval?.status === "validated" && (
              <section style={{ marginTop: 14, padding: 14, border: "1px solid #d5e4f3", borderRadius: 11, background: "#f6f9fd" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
                  <strong style={{ color: "#173f57", fontSize: 12 }}>Maquette validée · dossier de conception reçu</strong>
                  <span style={{ color: "#617487", fontSize: 10 }}>{typeof approval.approvedAt === "string" ? new Date(approval.approvedAt).toLocaleString("fr-FR") : "Date non précisée"}</span>
                </div>
                <p style={{ margin: "8px 0", color: "#526b74", fontSize: 11 }}>Type de produit : {typeof productProfile?.productTypeId === "string" ? productProfile.productTypeId : "À examiner"} · {components.length} composante(s) · {roles.length} espace(s) configuré(s)</p>
                {components.length > 0 && <div style={{ display: "grid", gap: 5, marginTop: 8 }}>
                  <strong style={{ color: "#526b74", fontSize: 10 }}>Composantes et décisions du client</strong>
                  {components.slice(0, 12).map((component, index) => <div key={String(component.id ?? index)} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 10, color: "#526b74" }}><span>{typeof component.title === "string" ? component.title : "Composante sans titre"}</span><strong>{component.status === "accepted" ? "Retenu" : component.status === "modified" ? "Modifié" : component.status === "rejected" ? "Écarté" : "À examiner"}</strong></div>)}
                </div>}
                {roles.length > 0 && <p style={{ margin: "8px 0 0", color: "#526b74", fontSize: 10 }}>Espaces : {roles.filter(role => role.enabled === true).map(role => typeof role.label === "string" ? role.label : "").filter(Boolean).join(" · ")}</p>}
                {visualModel && <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#fff", border: "1px solid #e1e9f0" }}>
                  <strong style={{ color: "#173f57", fontSize: 10 }}>Direction visuelle de la maquette</strong>
                  <p style={{ margin: "6px 0 3px", color: "#173642", fontSize: 12, fontWeight: 800 }}>{typeof visualModel.heroTitle === "string" ? visualModel.heroTitle : "Titre de l'aperçu"}</p>
                  <p style={{ margin: "0 0 6px", color: "#526b74", fontSize: 10 }}>{typeof visualModel.heroDescription === "string" ? visualModel.heroDescription : ""}</p>
                  <p style={{ margin: 0, color: "#617487", fontSize: 10 }}>{typeof visualModel.visualMood === "string" ? visualModel.visualMood : ""}</p>
                  {typeof visualModel.heroAction === "string" && <p style={{ margin: "6px 0 0", color: "#176b58", fontSize: 10 }}>Action principale : {visualModel.heroAction}</p>}
                </div>}
                {unresolved.length > 0 && <p style={{ margin: "8px 0 0", color: "#8a5b1b", fontSize: 10 }}>Points à clarifier : {unresolved.join(" · ")}</p>}
                <p style={{ margin: "8px 0 0", color: "#617487", fontSize: 10 }}>Palette : {typeof asRecord(approval.visual)?.palette === "string" ? String(asRecord(approval.visual)?.palette) : "non précisée"} · Aperçu : {typeof asRecord(approval.visual)?.device === "string" ? String(asRecord(approval.visual)?.device) : "non précisé"}</p>
              </section>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginTop: 16 }}>
              <label style={labelStyle}>Parcours
                <select value={journey} onChange={e => setJourneys(v => ({ ...v, [request.id]: e.target.value }))} style={inputStyle}>
                  <option value="drt">Diagnostic / DRT</option><option value="idp">Demande IDP</option><option value="catalogue">Catalogue</option>
                </select>
              </label>
              <label style={labelStyle}>Mode commercial
                <select value={mode} onChange={e => setModes(v => ({ ...v, [request.id]: e.target.value }))} style={inputStyle}>
                  <option value="custom_modular">Sur mesure modulaire</option><option value="packaged_product">Produit packagé</option><option value="standalone_service">Prestation autonome</option>
                </select>
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(150px,1fr) auto", gap: 10, alignItems: "end", marginTop: 14 }}>
              <label style={labelStyle}>Ajouter une prestation du catalogue ({tariffs.length} tarifs actifs)
                <select value={selectedTariffs[request.id] ?? ""} onChange={e => setSelectedTariffs(v => ({ ...v, [request.id]: e.target.value }))} style={inputStyle}>
                  <option value="">Choisir une prestation…</option>
                  {tariffs.map(tariff => <option key={tariff.id} value={tariff.id}>{tariff.label} · {money(tariff.unitPriceXof)} FCFA / {money(tariff.unitPriceXof * 4)} GDJ / {tariff.unitLabel}</option>)}
                </select>
              </label>
              <label style={labelStyle}>Niveau tarifaire
                <select value={complexities[request.id] ?? "standard"} onChange={e => setComplexities(v => ({ ...v, [request.id]: e.target.value }))} style={inputStyle}>
                  <option value="simple">Bas · simple (0,8×)</option>
                  <option value="standard">Moyen · standard (1×)</option>
                  <option value="complex">Élevé · complexe (1,35×)</option>
                  <option value="very_complex">Très élevé (1,75×)</option>
                </select>
              </label>
              <button type="button" onClick={() => addTariff(request)} disabled={busy === request.id || isPublished || request.autoQuotePublished === true || tariffs.length === 0} style={{ ...primaryButton, whiteSpace: "nowrap" }}>+ Ajouter</button>
            </div>

            <label style={{ ...labelStyle, marginTop: 14 }}>Périmètre fonctionnel structuré (JSON)
              <textarea rows={10} spellCheck={false} value={scopes[request.id] ?? initialScope(request)} disabled={request.autoQuotePublished === true} onChange={e => setScopes(v => ({ ...v, [request.id]: e.target.value }))} style={{ ...inputStyle, fontFamily: "monospace", resize: "vertical" }} />
            </label>
            <p style={{ color: "#70848b", fontSize: 10, lineHeight: 1.6 }}>Chaque ligne identifie une capacité, son domaine, son module, son traitement commercial et la clé du tarif administré. Le navigateur ne transmet aucun prix : le PCTD récupère les tarifs actifs côté serveur. Choisis une prestation et son niveau de complexité ; la ligne est ajoutée avec sa référence tarifaire, puis vérifie le périmètre avant calcul.</p>
            {!request.autoQuotePublished && !hasScopeItems && <p style={{ color: "#8a5b1b", fontSize: 11 }}>Le dossier de conception est bien reçu, mais aucune ligne commerciale n'a été tarifée. Sélectionne les prestations réelles dans le catalogue PCTD et ajoute-les avant de calculer le devis. Aucun prix n'est inventé automatiquement.</p>}
            <button type="button" disabled={busy === request.id || isPublished || request.autoQuotePublished === true || !hasScopeItems} onClick={() => void calculate(request)} style={primaryButton}>{busy === request.id ? "Calcul en cours…" : "Calculer avec le PCTD"}</button>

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
              {quote.subscriptionCoverage && <div style={{ margin: "8px 0 12px", padding: 12, border: "1px solid #b8dfce", borderRadius: 9, background: "#f1faf5", color: "#176b58", fontSize: 11 }}>
                <strong>Prise en charge par abonnement · {quote.subscriptionCoverage.planId}</strong>
                <p style={{ margin: "5px 0 0" }}>Crédit appliqué sur la création du projet : {money(quote.subscriptionCoverage.projectCreationCreditXof)} FCFA. {quote.subscriptionCoverage.projectOrdersUsed} droit(s) de commande déjà consommé(s) sur {quote.subscriptionCoverage.projectOrderLimit}.</p>
              </div>}
              <div style={{ display: "grid", gap: 6 }}>
                {quote.lines.map(line => <div key={line.itemId} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "7px 0", borderBottom: "1px solid #e2e9e9", fontSize: 11 }}>
                  <span style={{ color: "#526b74" }}>{line.label} · {line.status}</span><strong style={{ color: "#173642", whiteSpace: "nowrap" }}>{money(line.amountXof)} FCFA</strong>
                </div>)}
              </div>
              {quote.reviewReasons.length > 0 && <div style={{ marginTop: 12, padding: 10, background: "#fff5e8", borderRadius: 9, color: "#8a5b1b", fontSize: 11 }}>
                <strong>Vérifications nécessaires</strong>
                {quote.reviewReasons.map((reason, index) => <div key={reason.itemId + index} style={{ marginTop: 5 }}>{reason.itemId} · {reason.message}</div>)}
              </div>}
              {quote.customerCanAccept && !isPublished && !request.autoQuotePublished && <button type="button" disabled={busy === request.id} onClick={() => void publish(request)} style={{ ...primaryButton, marginTop: 12, background: "#173f57" }}>{busy === request.id ? "Publication…" : "Publier le devis au client"}</button>}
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
