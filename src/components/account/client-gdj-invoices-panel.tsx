"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type PaymentEvaluation =
  | { status: "ready"; invoiceTotalGdj: number; availableGdj: number; remainingGdj: number; shortfallGdj: 0; topUpXof: 0; surplusAfterTopUpGdj: number }
  | { status: "insufficient_balance"; invoiceTotalGdj: number; availableGdj: number; remainingGdj: 0; shortfallGdj: number; topUpXof: number; surplusAfterTopUpGdj: number }
  | { status: "already_paid" }
  | { status: "blocked"; reason: string };

type Invoice = {
  id: string;
  invoice_number: string;
  description: string;
  currency: string;
  total_amount: number;
  amountXof: number;
  amountGdj: number;
  due_date: string | null;
  created_at: string;
  gdj_payment_enabled: boolean;
  payment_status: string;
  factory_handoff_status: string | null;
  factory_job_id: string | null;
  paymentEvaluation: PaymentEvaluation;
  monnizPaymentRequest?: null | { id:string; external_reference:string; payer_name:string; status:string; review_note:string|null; amount_xof:number; created_at:string };
  feexpayPayin?: null | { id:string; reference:string|null; amount_xof:number; provider_status:string; settlement_status:string; created_at:string };
  payment: null | {
    payment_reference: string;
    amount_gdj: number;
    amount_xof: number;
    status: string;
    created_at: string;
    factory_handoff_status: string | null;
    factory_job_id: string | null;
    lines: Array<{
      line_index: number;
      quote_line_id: string;
      label: string;
      amount_xof: number;
      amount_gdj: number;
      payment_reference: string;
    }>;
  };
};

type FactoryPlanView = { version: number; payload: { projectTitle?: string; summary?: string | null; includedScope?: Array<{ dimension: string; value: string }> }; payload_digest: string; scope_digest: string };
type FactoryPlanState = { plan: FactoryPlanView | null; approval: { id: string; decision: string } | null };
type FactoryDelivery = {
  applicationArchive: string;
  sourceManifest: string;
  verificationReport: string;
};

type InvoiceResponse = {
  wallet: { availableGdj: number; equivalentXof: number };
  invoices: Invoice[];
};

const formatGdj = (value: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value) + " GDJ";
const formatXof = (value: number) => new Intl.NumberFormat("fr-FR").format(value) + " FCFA";

function handoffLabel(value: string | null | undefined) {
  if (!value) return "En attente du traitement de fabrication";
  const labels: Record<string, string> = {
    pending: "Transmission en attente",
    queued: "Dans la file de fabrication",
    already_queued: "Fabrication déjà programmée",
    handoff_pending: "Transmission à réconcilier",
    awaiting_plan: "En attente du plan de fabrication",
    awaiting_approval: "En attente de la revue humaine finale",
    ready: "Livrables approuvés · prêts à remettre",
    delivered: "Livrables remis au client",
    completed: "Livrables remis au client",
    needs_project_link: "Projet à associer au compte",
    building: "Fabrication en cours",
    completed: "Fabrication terminée",
    failed: "Échec à examiner",
  };
  return labels[value] ?? value.replaceAll("_", " ");
}

export function ClientGdjInvoicesPanel() {
  const [data, setData] = useState<InvoiceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shortfalls, setShortfalls] = useState<Record<string, { amountGdj: number; amountXof: number; surplusGdj: number }>>({});
  const [idempotencyKeys, setIdempotencyKeys] = useState<Record<string, string>>({});
  const [walletPin, setWalletPin] = useState("");
  const [monnizOpen, setMonnizOpen] = useState<Record<string, boolean>>({});
  const [monnizDetails, setMonnizDetails] = useState<Record<string, { payerName: string; reference: string }>>({});
  const [feexpayPhones, setFeexpayPhones] = useState<Record<string, string>>({});
  const [feexpayNetworks, setFeexpayNetworks] = useState<Record<string, "MTN" | "MOOV" | "CELTIIS BJ">>({});
  const [feexpayIdempotencyKeys, setFeexpayIdempotencyKeys] = useState<Record<string, string>>({});
  const [feexpayPayins, setFeexpayPayins] = useState<Record<string, { payinId: string; reference: string; status: string }>>({});
  const [feexpayBusy, setFeexpayBusy] = useState("");
  const [factoryPlans, setFactoryPlans] = useState<Record<string, FactoryPlanState>>({});
  const [factoryPlanBusy, setFactoryPlanBusy] = useState("");
  const [factoryConsent, setFactoryConsent] = useState<Record<string, boolean>>({});
  const [factoryDeliveries, setFactoryDeliveries] = useState<Record<string, FactoryDelivery>>({});
  const [factoryDeliveryBusy, setFactoryDeliveryBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/client/invoices", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Les factures GDJ ne sont pas disponibles.");
      setData(body as InvoiceResponse);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de charger les factures.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function loadFactoryPlan(invoice: Invoice) {
    setFactoryPlanBusy("load:" + invoice.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/client/invoices/${invoice.id}/factory-plan`, { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Lecture du plan impossible.");
      setFactoryPlans(current => ({ ...current, [invoice.id]: { plan: body.plan ?? null, approval: body.approval ?? null } }));
      if (!body.plan) setNotice("MerKora prépare automatiquement le plan de fabrication à partir des éléments validés de ton dossier.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Lecture du plan impossible."); }
    finally { setFactoryPlanBusy(""); }
  }

  async function approveFactoryPlan(invoice: Invoice) {
    if (factoryConsent[invoice.id] !== true) { setError("Confirme séparément le périmètre et le traitement IA avant de valider."); return; }
    setFactoryPlanBusy("approve:" + invoice.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/client/invoices/${invoice.id}/factory-plan`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmScope: true, aiProcessingConsent: true }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Confirmation du périmètre impossible.");
      setNotice("Périmètre confirmé. La revue administrative et l'autorisation d'exécution restent distinctes.");
      await loadFactoryPlan(invoice);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Confirmation impossible."); }
    finally { setFactoryPlanBusy(""); }
  }

  async function loadFactoryDelivery(invoice: Invoice) {
    setFactoryDeliveryBusy(invoice.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/client/invoices/${invoice.id}/factory-delivery`, { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.artifacts) {
        throw new Error(body.error ?? "Les livrables ne sont pas encore disponibles.");
      }
      setFactoryDeliveries(current => ({ ...current, [invoice.id]: body.artifacts as FactoryDelivery }));
      setNotice("Les livrables vérifiés sont disponibles. Les liens sécurisés expirent après dix minutes.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de récupérer les livrables.");
    } finally {
      setFactoryDeliveryBusy("");
    }
  }

  async function payWithFedaPay(invoice: Invoice) {
    setBusy("fedapay:" + invoice.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/payments/fedapay/invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId: invoice.id }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de préparer le règlement FedaPay.");
      if (typeof body.checkoutUrl !== "string" || !body.checkoutUrl.startsWith("https://")) throw new Error("Lien de paiement FedaPay invalide.");
      window.location.assign(body.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le paiement FedaPay est indisponible.");
      setBusy("");
    }
  }

  async function startFeexpayInvoice(invoice: Invoice) {
    const phoneNumber = feexpayPhones[invoice.id] ?? "";
    const network = feexpayNetworks[invoice.id] ?? "MTN";
    if (!/^((01\\d{8})|(22901\\d{8})|(229\\d{8}))$/.test(phoneNumber.replace(/[\\s().+-]/g, ""))) {
      setError("Saisis un numéro béninois valide. En sandbox, utilise le numéro de test fourni pour le réseau choisi.");
      return;
    }
    setFeexpayBusy("start:" + invoice.id); setError(""); setNotice("");
    const idempotencyKey = feexpayIdempotencyKeys[invoice.id] ?? crypto.randomUUID();
    setFeexpayIdempotencyKeys(current => ({ ...current, [invoice.id]: idempotencyKey }));
    try {
      const response = await fetch("/api/payments/feexpay", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "invoice", invoiceId: invoice.id, amountXof: invoice.amountXof,
          phoneNumber, network, idempotencyKey,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de démarrer le paiement FeexPay.");
      setFeexpayPayins(current => ({
        ...current,
        [invoice.id]: { payinId: String(body.payinId ?? ""), reference: String(body.reference ?? ""), status: String(body.status ?? "PENDING") },
      }));
      setNotice("Demande " + network + " envoyée pour la facture " + invoice.invoice_number + ". Confirme le paiement sur ton téléphone, puis vérifie son statut.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Paiement FeexPay indisponible.");
    } finally { setFeexpayBusy(""); }
  }

  async function checkFeexpayInvoice(invoice: Invoice) {
    const payin = feexpayPayins[invoice.id] ?? (invoice.feexpayPayin ? { payinId: invoice.feexpayPayin.id, reference: invoice.feexpayPayin.reference ?? "", status: invoice.feexpayPayin.provider_status } : undefined);
    if (!payin?.payinId) return;
    setFeexpayBusy("check:" + invoice.id); setError("");
    try {
      const response = await fetch("/api/payments/feexpay/status", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payinId: payin.payinId }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Le statut FeexPay n'a pas pu être vérifié.");
      setFeexpayPayins(current => ({
        ...current,
        [invoice.id]: { ...payin, status: String(body.status ?? "PENDING") },
      }));
      if (body.settlement === "settled") {
        setNotice("Paiement FeexPay confirmé. La facture " + invoice.invoice_number + " est acquittée.");
        await load();
      } else if (body.status === "FAILED") {
        setNotice("Le paiement a échoué. La facture reste à régler ; aucun acquittement n'a été enregistré.");
        setFeexpayPayins(current => { const next = { ...current }; delete next[invoice.id]; return next; });
        setFeexpayIdempotencyKeys(current => { const next = { ...current }; delete next[invoice.id]; return next; });
      } else {
        setNotice("Paiement toujours en attente. Confirme la demande sur ton téléphone MTN puis vérifie à nouveau.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vérification du statut impossible.");
    } finally { setFeexpayBusy(""); }
  }

  async function submitMonnizInvoice(invoice: Invoice) {
    const details = monnizDetails[invoice.id] ?? { payerName: "", reference: "" };
    if (details.payerName.trim().length < 2 || details.reference.trim().length < 3) {
      setError("Saisis le nom du payeur et la référence Monniz.");
      return;
    }
    setBusy("monniz:" + invoice.id);
    setError(""); setNotice("");
    try {
      const response = await fetch("/api/payments/monniz", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "invoice", invoiceId: invoice.id, amountXof: invoice.amountXof,
          payerName: details.payerName.trim(), reference: details.reference.trim(),
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La demande Monniz n'a pas pu être envoyée.");
      setNotice("Demande Monniz reçue pour la facture " + invoice.invoice_number + ". Elle reste en attente : un administrateur vérifiera le paiement avant de valider la facture.");
      setMonnizOpen(current => ({ ...current, [invoice.id]: false }));
      setMonnizDetails(current => ({ ...current, [invoice.id]: { payerName: "", reference: "" } }));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Envoi de la demande impossible.");
    } finally { setBusy(""); }
  }

  async function pay(invoice: Invoice) {
    if (walletPin.length !== 6) { setError("Saisis le code portefeuille à six chiffres."); return; }
    const key = idempotencyKeys[invoice.id] ?? crypto.randomUUID();
    setIdempotencyKeys(current => ({ ...current, [invoice.id]: key }));
    setBusy(invoice.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/client/invoices/${invoice.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: key, walletPin }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 409 && body.status === "insufficient_balance") {
        setShortfalls(current => ({
          ...current,
          [invoice.id]: {
            amountGdj: Number(body.shortfall_gdj ?? body.shortfallGdj ?? 0),
            amountXof: Number(body.top_up_xof ?? body.topUpXof ?? 0),
            surplusGdj: Number(body.surplus_after_top_up_gdj ?? body.surplusAfterTopUpGdj ?? 0),
          },
        }));
        setNotice("Le portefeuille ne couvre pas encore cette facture. Recharge uniquement le complément indiqué.");
        return;
      }
      if (!response.ok) throw new Error(body.error ?? body.message ?? "Le paiement n'a pas été confirmé.");
      setShortfalls(current => {
        const next = { ...current };
        delete next[invoice.id];
        return next;
      });
      setIdempotencyKeys(current => {
        const next = { ...current };
        delete next[invoice.id];
        return next;
      });
      setWalletPin("");
      setNotice(body.message ?? "Facture acquittée.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le paiement est momentanément indisponible.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section style={{ maxWidth: 1080, margin: "2rem auto", padding: "clamp(16px,3vw,26px)", border: "1px solid rgba(220,190,130,.24)", borderRadius: 22, background: "rgba(12,17,38,.82)", color: "#f8f5ff" }}>
      <div style={{ color: "#d6b77a", fontSize: 10, fontWeight: 800, letterSpacing: 1.7 }}>FACTURATION · PORTEFEUILLE GDJ</div>
      <h1 style={{ margin: "8px 0", fontSize: "clamp(24px,4vw,34px)" }}>Mes factures</h1>
      <p style={{ color: "#c2bfd0", lineHeight: 1.7, fontSize: 13 }}>Tu peux régler une facture en GDJ, directement par FedaPay ou par MTN Mobile Money via FeexPay. Le règlement FeexPay n’acquitte la facture qu’après confirmation du statut auprès du prestataire.</p>

      <div style={{ margin: "18px 0", padding: 16, borderRadius: 14, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)" }}>
        <span style={{ color: "#b9b4c9", fontSize: 11 }}>Solde disponible</span>
        <div style={{ fontSize: 25, fontWeight: 800, marginTop: 4 }}>{loading ? "Chargement…" : data ? formatGdj(data.wallet.availableGdj) : "—"}</div>
        {data && <div style={{ color: "#aaa5ba", fontSize: 12, marginTop: 4 }}>Équivalent : {formatXof(data.wallet.equivalentXof)}</div>}
        <Link href="/account/wallet" style={{ display: "inline-block", marginTop: 12, color: "#e4c78f", fontSize: 12, fontWeight: 800 }}>Alimenter mon portefeuille →</Link>
        <label style={{ display: "grid", gap: 6, marginTop: 14, maxWidth: 320, color: "#e5e1ef", fontSize: 11, fontWeight: 800 }}>Code portefeuille (6 chiffres)<input type="password" inputMode="numeric" maxLength={6} value={walletPin} onChange={event => setWalletPin(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
        <Link href="/account/wallet/pin" style={{ display: "inline-block", marginTop: 7, color: "#e4c78f", fontSize: 10, fontWeight: 800 }}>Configurer ou modifier le code portefeuille</Link>
      </div>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 10, background: "rgba(180,50,50,.14)", color: "#ffb8b0", fontSize: 12 }}>{error}</p>}
      {notice && <p role="status" style={{ padding: 12, borderRadius: 10, background: "rgba(40,140,100,.14)", color: "#a8edce", fontSize: 12 }}>{notice}</p>}

      {loading && <p style={{ color: "#b9b4c9" }}>Chargement des factures…</p>}
      {!loading && data?.invoices.length === 0 && <div style={{ padding: 22, border: "1px dashed rgba(255,255,255,.2)", borderRadius: 14, color: "#b9b4c9" }}>Aucune facture n'est encore disponible pour ton compte.</div>}

      <div style={{ display: "grid", gap: 14 }}>
        {data?.invoices.map(invoice => {
          const evaluation = invoice.paymentEvaluation;
          const shortfall = shortfalls[invoice.id];
          const paid = invoice.payment_status === "paid" || evaluation.status === "already_paid";
          const enabled = invoice.gdj_payment_enabled;
          const feexpayPayin = feexpayPayins[invoice.id] ?? (invoice.feexpayPayin ? { payinId: invoice.feexpayPayin.id, reference: invoice.feexpayPayin.reference ?? "", status: invoice.feexpayPayin.provider_status } : undefined);
          return (
            <article key={invoice.id} style={{ padding: 17, border: "1px solid rgba(255,255,255,.12)", borderRadius: 16, background: "rgba(255,255,255,.035)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ color: "#d6b77a", fontSize: 10, fontWeight: 800 }}>FACTURE {invoice.invoice_number}</div>
                  <h2 style={{ margin: "6px 0", fontSize: 18 }}>{invoice.description || "Prestation MerKora"}</h2>
                  <div style={{ color: "#aaa5ba", fontSize: 11 }}>Émise le {new Date(invoice.created_at).toLocaleDateString("fr-FR")}</div>
                </div>
                <span style={{ padding: "6px 10px", borderRadius: 99, background: paid ? "rgba(40,140,100,.18)" : "rgba(214,183,122,.12)", color: paid ? "#a8edce" : "#e4c78f", fontSize: 10, fontWeight: 800 }}>{paid ? "ACQUITTÉE" : invoice.payment_status === "void" ? "ANNULÉE" : "À RÉGLER"}</span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, margin: "16px 0", padding: 13, borderRadius: 12, background: "rgba(0,0,0,.16)" }}>
                <div><div style={{ color: "#aaa5ba", fontSize: 10 }}>Montant réel de la facture</div><strong style={{ display: "block", marginTop: 5 }}>{formatXof(invoice.amountXof)}</strong></div>
                <div><div style={{ color: "#aaa5ba", fontSize: 10 }}>Débit portefeuille GDJ</div><strong style={{ display: "block", marginTop: 5 }}>{formatGdj(invoice.amountGdj)}</strong></div>
                <div><div style={{ color: "#aaa5ba", fontSize: 10 }}>Solde portefeuille</div><strong style={{ display: "block", marginTop: 5 }}>{formatGdj(data.wallet.availableGdj)}</strong></div>
              </div>

              <div style={{ marginTop: 12, padding: 13, borderRadius: 12, border: "1px solid rgba(214,183,122,.28)", background: "rgba(214,183,122,.06)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <strong style={{ color: "#e4c78f", fontSize: 12 }}>Plan de fabrication · validations</strong>
                  <button type="button" disabled={factoryPlanBusy === "load:" + invoice.id} onClick={() => void loadFactoryPlan(invoice)} style={{ ...buttonStyle, padding: "8px 11px" }}>
                    {factoryPlanBusy === "load:" + invoice.id ? "Chargement…" : factoryPlans[invoice.id] ? "Actualiser le plan" : "Consulter le plan"}
                  </button>
                </div>
                {factoryPlans[invoice.id]?.plan && <>
                  <div style={{ marginTop: 10, color: "#f4e9d2", fontSize: 12, fontWeight: 800 }}>{factoryPlans[invoice.id].plan?.payload.projectTitle ?? invoice.description} · version {factoryPlans[invoice.id].plan?.version}</div>
                  <p style={{ color: "#c2bfd0", fontSize: 11, lineHeight: 1.6 }}>{factoryPlans[invoice.id].plan?.payload.summary ?? "Le plan reprend les éléments explicitement validés dans ton dossier."}</p>
                  <div style={{ display: "grid", gap: 7, maxHeight: 240, overflow: "auto" }}>
                    {(factoryPlans[invoice.id].plan?.payload.includedScope ?? []).map((item, index) => <div key={index} style={{ padding: 9, borderRadius: 8, background: "rgba(255,255,255,.045)", color: "#e5e1ef", fontSize: 11 }}><strong>{item.dimension.replaceAll("_", " ")}</strong><div style={{ marginTop: 3 }}>{item.value}</div></div>)}
                  </div>
                  {factoryPlans[invoice.id].approval?.decision === "approved" ? <p style={{ color: "#a8edce", fontSize: 11 }}>Ton périmètre est confirmé pour cette version.</p> : <>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 12, color: "#d7d1e2", fontSize: 11, lineHeight: 1.55 }}>
                      <input type="checkbox" checked={factoryConsent[invoice.id] === true} onChange={event => setFactoryConsent(current => ({ ...current, [invoice.id]: event.target.checked }))} />
                      <span>Je confirme le périmètre présenté et j'accepte que les informations de ce dossier soient traitées par l'IA de MerKora pour préparer et réaliser la solution.</span>
                    </label>
                    <button type="button" disabled={factoryPlanBusy === "approve:" + invoice.id} onClick={() => void approveFactoryPlan(invoice)} style={{ ...buttonStyle, marginTop: 10 }}>
                      {factoryPlanBusy === "approve:" + invoice.id ? "Enregistrement…" : "Confirmer le périmètre et le consentement"}
                    </button>
                  </>}
                </>}
                {!factoryPlans[invoice.id]?.plan && <p style={{ color: "#aaa5ba", fontSize: 11, lineHeight: 1.5 }}>Le plan apparaîtra ici dès que MerKora aura généré sa première version à partir des éléments validés du dossier.</p>}
              </div>

              {!paid && invoice.monnizPaymentRequest?.status === "pending_review" && <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "rgba(18,107,250,.12)", color: "#d5e2ff", fontSize: 12 }}>
                <strong>Paiement Monniz reçu · vérification en cours</strong>
                <div style={{ marginTop: 4 }}>Référence : {invoice.monnizPaymentRequest.external_reference} · {formatXof(Number(invoice.monnizPaymentRequest.amount_xof))}</div>
                <div style={{ marginTop: 4 }}>La facture sera acquittée après validation manuelle par MerKora.</div>
              </div>}
              {!paid && invoice.monnizPaymentRequest?.status === "rejected" && <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "rgba(180,50,50,.13)", color: "#ffc2bb", fontSize: 12 }}>
                <strong>Demande Monniz refusée</strong>
                <div style={{ marginTop: 4 }}>Motif : {invoice.monnizPaymentRequest.review_note || "Le paiement n'a pas pu être validé."}</div>
                <div style={{ marginTop: 4 }}>Tu peux effectuer un nouveau paiement et soumettre une nouvelle référence.</div>
              </div>}
              {paid && invoice.feexpayPayin?.settlement_status === "settled" && <div style={{ padding: 12, borderRadius: 10, background: "rgba(40,140,100,.12)", color: "#b5ead0", fontSize: 12 }}>
                <strong>Reçu FeexPay · MTN Mobile Money</strong>
                <div style={{ marginTop: 4 }}>Référence : {invoice.feexpayPayin.reference ?? "—"} · {formatXof(invoice.feexpayPayin.amount_xof)}</div>
                <div style={{ marginTop: 4 }}>Confirmé le {new Date(invoice.feexpayPayin.created_at).toLocaleString("fr-FR")}</div>
              </div>}
              {paid && invoice.factory_job_id && ["ready", "delivered", "completed"].includes(invoice.factory_handoff_status ?? "") && <div style={{ marginTop: 12, padding: 13, borderRadius: 12, border: "1px solid rgba(80,180,130,.3)", background: "rgba(40,140,100,.08)" }}>
                <strong style={{ color: "#b5ead0", fontSize: 12 }}>Livrables de ton projet</strong>
                <p style={{ color: "#c2d8ce", fontSize: 11, lineHeight: 1.55 }}>La réalisation a été vérifiée et approuvée par MerKora. Tu peux récupérer l'archive du projet et son rapport de vérification.</p>
                <button type="button" disabled={factoryDeliveryBusy === invoice.id} onClick={() => void loadFactoryDelivery(invoice)} style={{ ...buttonStyle, background: "#176b58", color: "#fff" }}>
                  {factoryDeliveryBusy === invoice.id ? "Préparation des liens sécurisés…" : "Récupérer les livrables"}
                </button>
                {factoryDeliveries[invoice.id] && <div style={{ display: "grid", gap: 7, marginTop: 10, fontSize: 11 }}>
                  <a href={factoryDeliveries[invoice.id].applicationArchive} target="_blank" rel="noreferrer" style={{ color: "#b5ead0", fontWeight: 800 }}>Télécharger l'archive de l'application ↗</a>
                  <a href={factoryDeliveries[invoice.id].sourceManifest} target="_blank" rel="noreferrer" style={{ color: "#b5ead0" }}>Consulter le manifeste des sources ↗</a>
                  <a href={factoryDeliveries[invoice.id].verificationReport} target="_blank" rel="noreferrer" style={{ color: "#b5ead0" }}>Consulter le rapport de vérification ↗</a>
                </div>}
              </div>}
              {paid && invoice.factory_handoff_status === "awaiting_approval" && <p style={{ marginTop: 10, color: "#e4c78f", fontSize: 11 }}>Le projet est fabriqué et attend la revue humaine finale avant remise des livrables.</p>}
              {paid && invoice.payment && <div style={{ padding: 12, borderRadius: 10, background: "rgba(40,140,100,.12)", color: "#b5ead0", fontSize: 12 }}>
                <strong>Reçu : {invoice.payment.payment_reference}</strong>
                <div style={{ marginTop: 4 }}>{formatGdj(invoice.payment.amount_gdj)} · {new Date(invoice.payment.created_at).toLocaleString("fr-FR")}</div>
                {invoice.payment.lines?.length > 0 && <div style={{ marginTop: 10, paddingTop: 9, borderTop: "1px solid rgba(255,255,255,.12)" }}>
                  <strong style={{ fontSize: 11 }}>Prestations débitées individuellement</strong>
                  <div style={{ display: "grid", gap: 6, marginTop: 7 }}>
                    {invoice.payment.lines.map(line => <div key={line.line_index} style={{ display: "flex", justifyContent: "space-between", gap: 12, color: "#d7eadf", fontSize: 11 }}>
                      <span>{line.line_index}. {line.label}</span>
                      <strong style={{ whiteSpace: "nowrap" }}>{formatXof(Number(line.amount_xof))} · {formatGdj(Number(line.amount_gdj))}</strong>
                    </div>)}
                  </div>
                </div>}
                <div style={{ marginTop: 7 }}>Fabrication : {handoffLabel(invoice.payment.factory_handoff_status)}</div>
                {invoice.payment.factory_job_id && <div style={{ marginTop: 4 }}>Référence Fabrique : {invoice.payment.factory_job_id}</div>}
              </div>}

              {!paid && invoice.payment_status === "unpaid" && <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
                <div style={{ display: "grid", gap: 9, padding: 13, borderRadius: 12, background: "rgba(40,130,90,.08)", border: "1px solid rgba(80,180,130,.28)" }}>
                  <strong style={{ color: "#b5ead0", fontSize: 12 }}>MTN Mobile Money · FeexPay</strong>
                  {feexpayPayin && feexpayPayin.status !== "FAILED" ? (
                    <div style={{ display: "grid", gap: 7, color: "#d7eadf", fontSize: 11 }}>
                      <span>Référence : {feexpayPayin.reference || "en cours d'attribution"} · Statut : {feexpayPayin.status}</span>
                      <button type="button" disabled={feexpayBusy === "check:" + invoice.id} onClick={() => void checkFeexpayInvoice(invoice)} style={{ ...buttonStyle, background: "#176b58", color: "#fff" }}>
                        {feexpayBusy === "check:" + invoice.id ? "Vérification…" : "Vérifier le statut FeexPay"}
                      </button>
                    </div>
                  ) : (
                    <>
                      {feexpayPayin?.status === "FAILED" && <span style={{ color: "#ffc2bb", fontSize: 11 }}>La demande précédente a échoué. Tu peux en démarrer une nouvelle.</span>}
                      <label style={{ display: "grid", gap: 5, color: "#d7eadf", fontSize: 11 }}>Réseau Mobile Money Bénin
                        <select value={feexpayNetworks[invoice.id] ?? "MTN"} onChange={event => setFeexpayNetworks(current => ({ ...current, [invoice.id]: event.target.value as "MTN" | "MOOV" | "CELTIIS BJ" }))}>
                          <option value="MTN">MTN Bénin</option><option value="MOOV">Moov Bénin</option><option value="CELTIIS BJ">Celtiis Bénin</option>
                        </select>
                      </label>
                      <label style={{ display: "grid", gap: 5, color: "#d7eadf", fontSize: 11 }}>Numéro béninois
                        <input value={feexpayPhones[invoice.id] ?? ""} onChange={event => setFeexpayPhones(current => ({ ...current, [invoice.id]: event.target.value }))} inputMode="tel" placeholder="01XXXXXXXX ou 22901XXXXXXXX" />
                      </label>
                      <button type="button" disabled={feexpayBusy === "start:" + invoice.id} onClick={() => void startFeexpayInvoice(invoice)} style={{ ...buttonStyle, background: "#176b58", color: "#fff" }}>
                        {feexpayBusy === "start:" + invoice.id ? "Envoi de la demande…" : "Payer par " + (feexpayNetworks[invoice.id] ?? "MTN") + " avec FeexPay"}
                      </button>
                    </>
                  )}
                  <span style={{ color: "#aaa5ba", fontSize: 10 }}>Confirme la demande sur le téléphone associé. La facture ne sera marquée payée qu'après confirmation officielle de FeexPay.</span>
                </div>
                <button type="button" disabled={busy === "fedapay:" + invoice.id} onClick={() => void payWithFedaPay(invoice)} style={{ ...buttonStyle, background: "linear-gradient(135deg,#2864f0,#1747b8)", color: "#fff" }}>
                  {busy === "fedapay:" + invoice.id ? "Ouverture de FedaPay…" : "Payer directement avec FedaPay"}
                </button>
                <div style={{ color: "#aaa5ba", fontSize: 11 }}>FedaPay affichera les moyens de paiement disponibles pour ton compte : Mobile Money et autres options proposées par le prestataire.</div>
                <button type="button" onClick={() => setMonnizOpen(current => ({ ...current, [invoice.id]: !current[invoice.id] }))} style={{ ...buttonStyle, background: "rgba(18,107,250,.16)", border: "1px solid rgba(95,153,255,.55)", color: "#d9e7ff" }}>Payer avec Monniz · validation manuelle</button>
                {monnizOpen[invoice.id] && <div style={{ display: "grid", gap: 10, padding: 13, borderRadius: 12, background: "rgba(18,107,250,.08)", border: "1px solid rgba(95,153,255,.3)" }}>
                  <p style={{ margin: 0, color: "#d5e2ff", fontSize: 12, lineHeight: 1.6 }}>Règle exactement {formatXof(invoice.amountXof)} via ton lien Monniz sécurisé, puis indique le nom du payeur et la référence. La facture ne sera acquittée qu'après contrôle manuel par un administrateur.</p>
                  <img src="/images/monniz-merchant-qr.png" alt="QR code Monniz MerKora GDJ" width="220" height="220" style={{ width: "min(100%,220px)", height: "auto", margin: "0 auto", background: "#fff", borderRadius: 10, padding: 6 }} />
                  <a href="https://monniz.com/p/paiement-securise-via-merkora-gdj-37f24k" target="_blank" rel="noreferrer" style={{ color: "#b9d2ff", fontSize: 12, fontWeight: 800, textAlign: "center" }}>Ouvrir le paiement sécurisé Monniz ↗</a>
                  <label style={{ display: "grid", gap: 5, color: "#d5d0e2", fontSize: 11 }}>Nom du payeur
                    <input value={monnizDetails[invoice.id]?.payerName ?? ""} onChange={event => setMonnizDetails(current => ({ ...current, [invoice.id]: { payerName: event.target.value, reference: current[invoice.id]?.reference ?? "" } }))} maxLength={160} placeholder="Nom et prénom du payeur" />
                  </label>
                  <label style={{ display: "grid", gap: 5, color: "#d5d0e2", fontSize: 11 }}>Référence Monniz
                    <input value={monnizDetails[invoice.id]?.reference ?? ""} onChange={event => setMonnizDetails(current => ({ ...current, [invoice.id]: { payerName: current[invoice.id]?.payerName ?? "", reference: event.target.value } }))} maxLength={200} placeholder="Référence reçue après paiement" />
                  </label>
                  <button type="button" disabled={busy === "monniz:" + invoice.id} onClick={() => void submitMonnizInvoice(invoice)} style={{ ...buttonStyle, background: "#126bfa", color: "#fff" }}>{busy === "monniz:" + invoice.id ? "Envoi…" : "Envoyer la preuve pour vérification"}</button>
                </div>}
              </div>}
              {!paid && !enabled && <p style={{ color: "#aaa5ba", fontSize: 12 }}>Le paiement par portefeuille GDJ n'est pas activé pour cette facture. Le règlement direct FedaPay reste disponible si la facture est à régler.</p>}
              {!paid && enabled && evaluation.status === "ready" && <button type="button" disabled={busy === invoice.id} onClick={() => void pay(invoice)} style={buttonStyle}>{busy === invoice.id ? "Paiement en cours…" : "Payer la facture en GDJ"}</button>}
              {!paid && enabled && evaluation.status === "insufficient_balance" && <div style={{ color: "#e4c78f", fontSize: 12 }}>Il manque {formatGdj(evaluation.shortfallGdj)}. Recharge au moins {formatXof(evaluation.topUpXof)} pour pouvoir régler la facture. <Link href="/account/wallet" style={{ color: "#f0d7a8", fontWeight: 800 }}>Recharger le complément →</Link></div>}
              {shortfall && <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "rgba(214,183,122,.1)", color: "#f0d7a8", fontSize: 12 }}>
                Complément nécessaire : <strong>{formatGdj(shortfall.amountGdj)}</strong> · Recharge minimale estimée : <strong>{formatXof(shortfall.amountXof)}</strong>
                {shortfall.surplusGdj > 0 && <div style={{ marginTop: 4 }}>Après conversion, {formatGdj(shortfall.surplusGdj)} resteront dans ton portefeuille après paiement.</div>}
                <Link href="/account/wallet" style={{ display: "inline-block", marginTop: 9, color: "#f0d7a8", fontWeight: 800 }}>Recharger le complément →</Link>
              </div>}
              {!paid && enabled && evaluation.status === "blocked" && <p style={{ color: "#ffcc9d", fontSize: 12 }}>Cette facture ne peut pas être réglée : {evaluation.reason === "quote_not_accepted" ? "le devis correspondant n'est pas accepté." : "son statut ne permet pas le paiement."}</p>}
            </article>
          );
        })}
      </div>

      <button type="button" onClick={() => void load()} disabled={loading} style={{ ...buttonStyle, marginTop: 16, background: "transparent", border: "1px solid rgba(255,255,255,.2)", color: "#e8e4f2" }}>Actualiser les factures</button>
    </section>
  );
}

const buttonStyle = { border: 0, borderRadius: 10, padding: "12px 16px", background: "linear-gradient(135deg,#d8b87d,#a8874f)", color: "#182033", fontWeight: 800, cursor: "pointer" as const, fontSize: 12 };
