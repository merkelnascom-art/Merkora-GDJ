"use client";

import { useEffect, useState } from "react";

const inputStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", border: "1px solid #d8e2e5",
  borderRadius: 9, padding: "11px 12px", color: "#173642", background: "#fff", fontSize: 13,
};
const labelStyle: React.CSSProperties = { display: "grid", gap: 6, color: "#526b74", fontSize: 12, fontWeight: 700 };

function money(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

export function WalletTopUpForm() {
  const [paymentMethod, setPaymentMethod] = useState<"celtiis" | "mtn">("celtiis");
  const [amount, setAmount] = useState("250");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [submissionLocked, setSubmissionLocked] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [fedapayIdempotencyKey, setFedapayIdempotencyKey] = useState(() => crypto.randomUUID());
  const [fedapayBusy, setFedapayBusy] = useState(false);
  const [fedapayError, setFedapayError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ requestId: string; amountGdj: number; amountXof: number; status: string } | null>(null);
  const [requests, setRequests] = useState<Array<{ id: string; payment_method: string; amount_xof: number; amount_gdj: number; status: string; review_note: string | null; created_at: string }>>([]);
  const [historyError, setHistoryError] = useState("");

  const amountXof = Number(amount);
  const validAmount = Number.isSafeInteger(amountXof) && amountXof >= 250 && Number.isSafeInteger(amountXof * 4);
  const amountGdj = validAmount ? amountXof * 4 : 0;
  const phone = paymentMethod === "celtiis" ? "0192023534" : "0197731270";


  async function refreshRequests() {
    try {
      const response = await fetch("/api/wallet/topups", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Historique indisponible.");
      setRequests(Array.isArray(body.requests) ? body.requests : []);
      setHistoryError("");
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "Historique indisponible.");
    }
  }

  useEffect(() => { void refreshRequests(); }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess(null);
    if (!validAmount) {
      setError("Le montant minimum est de 250 FCFA.");
      return;
    }
    if (!reference.trim() && !proof) {
      setError("Ajoute la référence de transaction ou une photo du reçu.");
      return;
    }
    const form = new FormData();
    form.set("paymentMethod", paymentMethod);
    form.set("amountXof", String(amountXof));
    form.set("idempotencyKey", idempotencyKey);
    form.set("externalReference", reference.trim());
    if (proof) form.set("proof", proof);
    setBusy(true);
    setSubmissionLocked(true);
    let definitiveRejection = false;
    try {
      const response = await fetch("/api/wallet/topups", { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        definitiveRejection = response.status >= 400 && response.status < 500;
        throw new Error(body.error ?? "La demande n'a pas pu être envoyée.");
      }
      setSuccess({
        requestId: String(body.request?.request_id ?? ""),
        amountGdj: Number(body.request?.amount_gdj ?? amountGdj),
        amountXof: Number(body.request?.amount_xof ?? amountXof),
        status: String(body.request?.status ?? "pending_review"),
      });
      setReference("");
      setProof(null);
      setIdempotencyKey(crypto.randomUUID());
      setSubmissionLocked(false);
      void refreshRequests();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "La demande n'a pas pu être envoyée.");
      if (definitiveRejection) {
        setSubmissionLocked(false);
        setIdempotencyKey(crypto.randomUUID());
      }
    } finally {
      setBusy(false);
    }
  }

  async function payWithFedaPay() {
    setFedapayError("");
    if (!validAmount) {
      setFedapayError("Le montant minimum est de 250 FCFA.");
      return;
    }
    setFedapayBusy(true);
    try {
      const response = await fetch("/api/payments/fedapay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountXof, idempotencyKey: fedapayIdempotencyKey }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de préparer le paiement FedaPay.");
      if (body.alreadyPaid === true) {
        setFedapayError("Ce paiement est déjà confirmé. Actualise ton portefeuille pour voir le crédit GDJ.");
        setFedapayBusy(false);
        return;
      }
      const checkoutUrl = String(body.checkoutUrl ?? "");
      if (!/^https:\/\//i.test(checkoutUrl)) throw new Error("Le lien de paiement FedaPay reçu est invalide.");
      window.location.assign(checkoutUrl);
    } catch (cause) {
      setFedapayError(cause instanceof Error ? cause.message : "Le paiement FedaPay est momentanément indisponible.");
      setFedapayBusy(false);
    }
  }

  return (
    <section style={{ maxWidth: 980, margin: "0 auto 2rem", padding: "clamp(18px,3vw,26px)", borderRadius: 18, border: "1px solid #dce6ec", background: "#fff", color: "#173b4b" }}>
      <div style={{ color: "#b28c4e", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>RECHARGE MANUELLE</div>
      <h2 style={{ margin: "7px 0", fontSize: 22 }}>Acheter des GDJ</h2>
      <p style={{ margin: "0 0 18px", color: "#687f8d", fontSize: 13, lineHeight: 1.65 }}>
        Cette partie sert uniquement à ajouter des GDJ à ton portefeuille. Envoie d'abord l'argent depuis ton téléphone, puis transmets la référence ou le reçu. Le crédit sera ajouté uniquement après vérification par l'administrateur.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))", gap: 10, marginBottom: 18 }}>
        <div style={{ border: "1px solid #cfe5d9", borderRadius: 12, padding: 13, background: "#f1f8f5" }}>
          <strong style={{ display: "block", color: "#176b58", fontSize: 13 }}>1. Recharge = crédit (+ GDJ)</strong>
          <p style={{ margin: "6px 0 0", color: "#58736a", fontSize: 12, lineHeight: 1.6 }}>Tu paies en FCFA par Celtiis ou MTN. Après contrôle du paiement, MerKora ajoute les GDJ à ton solde.</p>
        </div>
        <div style={{ border: "1px solid #e5d9c4", borderRadius: 12, padding: 13, background: "#fbf8f1" }}>
          <strong style={{ display: "block", color: "#8a6936", fontSize: 13 }}>2. Dépense = débit (− GDJ)</strong>
          <p style={{ margin: "6px 0 0", color: "#75664e", fontSize: 12, lineHeight: 1.6 }}>Ce n'est pas une recharge : une fonctionnalité payante affichera son prix en GDJ. Tu devras confirmer avant le débit. Si l'opération échoue après réservation des crédits, ceux-ci devront être libérés ou restaurés.</p>
        </div>
      </div>
      <p style={{ margin: "0 0 18px", color: "#687f8d", fontSize: 11, lineHeight: 1.6 }}>
        Important : les dépenses seront lancées depuis la fonctionnalité concernée, pas depuis ce formulaire de recharge.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 12, marginBottom: 18 }}>
        <button type="button" onClick={() => setPaymentMethod("celtiis")} aria-pressed={paymentMethod === "celtiis"} disabled={submissionLocked} style={{ textAlign: "left", border: paymentMethod === "celtiis" ? "2px solid #176b58" : "1px solid #d8e2e5", borderRadius: 12, padding: 14, background: paymentMethod === "celtiis" ? "#f1f8f5" : "#fff", cursor: "pointer", color: "#173b4b" }}>
          <span style={{ display: "block", fontSize: 11, color: "#70848b" }}>CELTIIS MONEY</span>
          <strong style={{ display: "block", fontSize: 21, margin: "5px 0" }}>0192023534</strong>
          <span style={{ fontSize: 11 }}>Compte de réception MerKora</span>
        </button>
        <button type="button" onClick={() => setPaymentMethod("mtn")} aria-pressed={paymentMethod === "mtn"} disabled={submissionLocked} style={{ textAlign: "left", border: paymentMethod === "mtn" ? "2px solid #176b58" : "1px solid #d8e2e5", borderRadius: 12, padding: 14, background: paymentMethod === "mtn" ? "#f1f8f5" : "#fff", cursor: "pointer", color: "#173b4b" }}>
          <span style={{ display: "block", fontSize: 11, color: "#70848b" }}>MTN MOBILE MONEY</span>
          <strong style={{ display: "block", fontSize: 21, margin: "5px 0" }}>0197731270</strong>
          <span style={{ fontSize: 11 }}>Compte de réception MerKora</span>
        </button>
      </div>

      <div style={{ padding: 14, borderRadius: 12, background: "#f5f7f9", marginBottom: 18, fontSize: 12, lineHeight: 1.7 }}>
        <strong>Étapes à suivre</strong>
        <ol style={{ margin: "7px 0 0", paddingLeft: 20 }}>
          <li>Choisis {paymentMethod === "celtiis" ? "Celtiis" : "MTN"} et envoie le montant exact au <strong>{phone}</strong>.</li>
          <li>Conserve la référence de transaction ou fais une capture du reçu.</li>
          <li>Remplis le formulaire ci-dessous et envoie ta demande.</li>
          <li>Après vérification, l'administrateur valide le paiement et tes GDJ sont crédités.</li>
        </ol>
      </div>

      <form onSubmit={submit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 13, alignItems: "end" }}>
        <label style={labelStyle}>Montant envoyé (FCFA)
          <input required type="number" min="250" step="1" disabled={submissionLocked} value={amount} onChange={event => setAmount(event.target.value)} style={inputStyle} />
        </label>
        <div style={{ borderRadius: 10, padding: 12, background: "#f1f8f5", minHeight: 43 }}>
          <span style={{ display: "block", color: "#688078", fontSize: 10 }}>TU RECEVRAS</span>
          <strong style={{ fontSize: 20, color: "#176b58" }}>{validAmount ? money(amountGdj) : "—"} GDJ</strong>
          <span style={{ display: "block", color: "#688078", fontSize: 10 }}>Conversion : 1 FCFA = 4 GDJ</span>
        </div>
        <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Référence de transaction (facultatif si tu joins une photo)
          <input disabled={submissionLocked} value={reference} onChange={event => setReference(event.target.value)} maxLength={200} placeholder="Ex. référence indiquée par Celtiis ou MTN" style={inputStyle} />
        </label>
        <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Photo du reçu (facultatif si tu saisis la référence)
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={submissionLocked} onChange={event => setProof(event.target.files?.[0] ?? null)} style={{ ...inputStyle, padding: 9 }} />
          <span style={{ color: "#7b8d94", fontSize: 10, fontWeight: 400 }}>JPG, PNG ou WebP · 5 Mo maximum · image conservée en privé</span>
        </label>
        {submissionLocked && <p role="status" style={{ gridColumn: "1 / -1", margin: 0, color: "#8a6936", fontSize: 11 }}>Une tentative peut déjà avoir été enregistrée. Réessaie avec les mêmes informations : la même clé empêchera une demande en double.</p>}
        {error && <p role="alert" style={{ gridColumn: "1 / -1", margin: 0, color: "#a33a2b", fontSize: 12 }}>{error}</p>}
        {success && <div role="status" style={{ gridColumn: "1 / -1", padding: 13, borderRadius: 10, background: "#eaf6ef", color: "#176b58", fontSize: 12, lineHeight: 1.6 }}>
          <strong>{success.status === "approved" ? "Recharge déjà validée." : success.status === "rejected" ? "Cette demande a été refusée." : "Demande envoyée, en attente de vérification."}</strong><br />
          {money(success.amountXof)} FCFA · {money(success.amountGdj)} GDJ. {success.status === "approved" ? "Le crédit a déjà été ajouté à ton portefeuille." : success.status === "rejected" ? "Consulte le motif dans l'historique de tes demandes." : "Aucun crédit n'a encore été ajouté à ton portefeuille."} Référence de demande : {success.requestId}
        </div>}
        <button type="submit" disabled={busy || !validAmount} style={{ gridColumn: "1 / -1", border: 0, borderRadius: 9, padding: "13px 18px", background: "#176b58", color: "#fff", fontWeight: 800, cursor: busy ? "wait" : "pointer", opacity: busy || !validAmount ? .6 : 1 }}>
          {busy ? "Envoi de la demande…" : submissionLocked ? "Réessayer la même demande" : "J'ai effectué le paiement — envoyer la preuve"}
        </button>
        {fedapayError && <p role="alert" style={{ gridColumn: "1 / -1", margin: 0, color: "#a33a2b", fontSize: 12 }}>{fedapayError}</p>}
        <button type="button" onClick={() => void payWithFedaPay()} disabled={fedapayBusy || busy || !validAmount} style={{ gridColumn: "1 / -1", border: "1px solid #b28c4e", borderRadius: 9, padding: "13px 18px", background: "#fffaf0", color: "#795b2b", fontWeight: 800, cursor: fedapayBusy ? "wait" : "pointer", opacity: fedapayBusy || busy || !validAmount ? .6 : 1 }}>
          {fedapayBusy ? "Préparation du paiement sécurisé…" : "Payer automatiquement avec FedaPay"}
        </button>
        <p style={{ gridColumn: "1 / -1", margin: 0, color: "#71848b", fontSize: 10, lineHeight: 1.6 }}>
          FedaPay ouvre sa page de paiement sécurisée. Le portefeuille GDJ ne sera crédité qu'après confirmation vérifiée par le serveur.
        </p>
      </form>
    </section>
  );
}
