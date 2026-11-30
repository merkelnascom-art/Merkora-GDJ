"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { clearPendingWalletTransfer, confirmPendingWalletTransfer, readPendingWalletTransfer, savePendingWalletTransfer, type PendingWalletTransfer, type WalletTransferStorage } from "../../lib/merkora-core/pending-wallet-transfer";\nimport { isGdjWalletReference, normalizeGdjWalletReference } from "../../lib/merkora-core/gdj-wallet-reference";

type WalletEntry = {
  id: string;
  entry_kind: string;
  amount_half_gdj: number;
  transfer_amount_half_gdj?: number | null;
  fee_half_gdj?: number | null;
  credit_source?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
};

type WalletSummary = {
  wallet: { id: string; wallet_number: string; status: string; created_at: string };
  balance: {
    available_gdj: number;
    reserved_gdj: number;
    spent_gdj: number;
    credited_gdj: number;
    received_gdj: number;
    transferred_out_gdj: number;
    transfer_fees_gdj: number;
  };
  recent_entries: WalletEntry[];
  credited_by_source?: Record<string, number>;
};

type Recipient = { wallet_number: string; display_name: string };

const sourceLabels: Record<string, string> = { welcome: "Bienvenue", purchased: "Recharge achetée", promotional: "Promotion", subscription: "Abonnement", referral: "Parrainage", admin_adjustment: "Ajustement administrateur" };

const labels: Record<string, string> = {
  credit: "Crédit GDJ",
  spend: "Prestation payée",
  reserve: "Crédits réservés",
  release: "Réservation libérée",
  spend_reserved: "Prestation réglée",
  restore: "Crédits restaurés",
  transfer_out: "Transfert envoyé",
  transfer_in: "Transfert reçu",
};

function gdj(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value);
}

function fcfa(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value);
}

function entryAmount(entry: WalletEntry) {
  if (entry.entry_kind === "transfer_out") return (entry.transfer_amount_half_gdj ?? entry.amount_half_gdj) / 2;
  return entry.amount_half_gdj / 2;
}

export function WalletDashboard() {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [showBalance, setShowBalance] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [walletNumber, setWalletNumber] = useState("");
  const [amount, setAmount] = useState("10");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [pendingTransfer, setPendingTransfer] = useState<PendingWalletTransfer | null>(null);
  const [busy, setBusy] = useState(false);\n  const [walletNumberCopied, setWalletNumberCopied] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/wallet", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de charger le portefeuille.");
      setSummary(body.wallet as WalletSummary);
      setError("");
    } catch (cause) {
      setSummary(null);
      setError(cause instanceof Error ? cause.message : "Le portefeuille est momentanément indisponible.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    let storage: WalletTransferStorage | null = null;
    try { storage = window.localStorage; } catch { return; }
    const pending = readPendingWalletTransfer(storage);
    if (!pending) return;
    setPendingTransfer(pending);
    setWalletNumber(pending.recipientWalletNumber);
    setAmount(String(pending.amountGdj));
    setIdempotencyKey(pending.idempotencyKey);
    setNotice(pending.submitted
      ? "Un transfert précédent attend une confirmation. Réessaie exactement la même opération pour vérifier son résultat."
      : "Ton opération préparée a été récupérée. Vérifie le destinataire avant de confirmer.");

    let cancelled = false;
    void fetch("/api/wallet/recipient", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ walletNumber: pending.recipientWalletNumber }),
    }).then(async response => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Destinataire momentanément indisponible.");
      if (!cancelled) setRecipient(body.recipient as Recipient);
    }).catch(cause => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Le destinataire n'a pas pu être rechargé.");
    });
    return () => { cancelled = true; };
  }, []);

  const amountValue = Number(amount);
  const validAmount = Number.isSafeInteger(amountValue) && amountValue >= 10;
  const fee = validAmount ? Math.floor(amountValue / 10) * 1.5 : 0;
  const totalDebit = validAmount ? amountValue + fee : 0;
  const canAfford = Boolean(pendingTransfer?.submitted || (summary && validAmount && summary.balance.available_gdj >= totalDebit));

  const statusLabel = useMemo(() => {
    if (summary?.wallet.status === "active") return "Actif";
    if (summary?.wallet.status === "frozen") return "Suspendu temporairement";
    if (summary?.wallet.status === "closed") return "Fermé";
    return summary?.wallet.status ?? "Indisponible";
  }, [summary]);

  function getTransferStorage(): WalletTransferStorage | null {
    try { return window.localStorage; } catch { return null; }
  }

  async function lookupRecipient() {
    let normalizedReference = "";
    const pendingLegacyReference = pendingTransfer?.submitted
      && pendingTransfer.recipientWalletNumber === walletNumber.trim().toUpperCase();
    if (pendingLegacyReference) normalizedReference = pendingTransfer.recipientWalletNumber;
    else {
      try { normalizedReference = normalizeGdjWalletReference(walletNumber); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Référence de portefeuille invalide."); return; }
    }
    const storage = getTransferStorage();
    if (!storage) {
      setError("Le stockage sécurisé de cette opération est indisponible sur cet appareil. Le transfert est bloqué pour éviter un double débit en cas de coupure.");
      return;
    }
    const existing = readPendingWalletTransfer(storage);
    const sameOperation = existing
      && existing.recipientWalletNumber === normalizedReference
      && existing.amountGdj === amountValue;
    if (existing?.submitted && !sameOperation) {
      setError("Un transfert précédent n'est pas encore résolu. Réessaie d'abord exactement cette opération ; ses coordonnées ne peuvent pas être modifiées.");
      return;
    }

    setBusy(true);
    setNotice("");
    setError("");
    setRecipient(null);
    try {
      const response = await fetch("/api/wallet/recipient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletNumber: normalizedReference }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Destinataire introuvable.");
      const next: PendingWalletTransfer = sameOperation && existing
        ? existing
        : {
            recipientWalletNumber: String(body.recipient.wallet_number),
            amountGdj: amountValue,
            idempotencyKey: crypto.randomUUID(),
            submitted: false,
            updatedAt: new Date().toISOString(),
          };
      savePendingWalletTransfer(storage, next);
      setPendingTransfer(next);
      setRecipient(body.recipient as Recipient);
      setIdempotencyKey(next.idempotencyKey);
      setNotice(next.submitted
        ? "Destinataire retrouvé. Réessaie avec la même clé pour confirmer le résultat du transfert précédent."
        : "Identité du destinataire vérifiée. Vérifie le montant et les frais avant de confirmer.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Recherche du destinataire impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTransfer() {
    const storage = getTransferStorage();
    const recipientWalletNumber = recipient?.wallet_number ?? pendingTransfer?.recipientWalletNumber;
    if (!storage || !recipientWalletNumber || !idempotencyKey || (!canAfford && !pendingTransfer?.submitted)) return;
    if (pendingTransfer && (
      pendingTransfer.idempotencyKey !== idempotencyKey
      || pendingTransfer.recipientWalletNumber !== recipientWalletNumber
      || pendingTransfer.amountGdj !== amountValue
    )) {
      setError("Les coordonnées ne correspondent pas à l'opération GDJ enregistrée. Aucun transfert n'a été envoyé.");
      return;
    }

    const operation: PendingWalletTransfer = pendingTransfer ?? {
      recipientWalletNumber,
      amountGdj: amountValue,
      idempotencyKey,
      submitted: false,
      updatedAt: new Date().toISOString(),
    };
    const submitted: PendingWalletTransfer = { ...operation, submitted: true, updatedAt: new Date().toISOString() };
    try {
      // Persist before sending: if the phone closes after the server commits,
      // the next visit retries the exact same idempotency key.
      savePendingWalletTransfer(storage, submitted);
    } catch {
      setError("Impossible de conserver la clé de sécurité sur cet appareil. Le transfert n'a pas été envoyé.");
      return;
    }
    setPendingTransfer(submitted);
    setBusy(true);
    setError("");
    setNotice("Demande envoyée. Garde cette opération inchangée jusqu'à sa confirmation.");
    let outcomeUnknown = true;
    try {
      const response = await fetch("/api/wallet/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientWalletNumber,
          amountGdj: amountValue,
          idempotencyKey,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        // A complete 4xx response means the RPC rejected the transaction before
        // commit. Keep the key as a draft; a timeout/5xx remains unresolved.
        if (response.status >= 400 && response.status < 500) {
          outcomeUnknown = false;
          const prepared = { ...submitted, submitted: false, updatedAt: new Date().toISOString() };
          savePendingWalletTransfer(storage, prepared);
          setPendingTransfer(prepared);
        }
        throw new Error(body?.error ?? "Le transfert n'a pas abouti.");
      }
      if (body?.transfer?.status !== "completed" || typeof body.transfer.transfer_id !== "string") {
        throw new Error("La réponse du serveur ne confirme pas le transfert. Réessaie la même opération sans modifier ses coordonnées.");
      }
      confirmPendingWalletTransfer(storage, idempotencyKey);
      setPendingTransfer(null);
      setNotice("Transfert confirmé. Le destinataire reçoit exactement le montant annoncé.");
      setRecipient(null);
      setWalletNumber("");
      setIdempotencyKey("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le transfert est momentanément indisponible.");
      setNotice(outcomeUnknown
        ? "Le résultat peut être incertain. Réessaie la même opération ; la clé persistante empêche un second débit."
        : "Le serveur a rejeté cette tentative sans valider le transfert. Tu peux corriger les informations puis recommencer.");
      // An unknown outcome deliberately keeps submitted=true and the same key.
    } finally {
      setBusy(false);
    }
  }

  function resetRecipient() {
    if (pendingTransfer?.submitted) return;
    const storage = getTransferStorage();
    if (storage && pendingTransfer) {
      // Prepared operations have not been sent, so replacing their key is safe.
      clearPendingWalletTransfer(storage, pendingTransfer.idempotencyKey);
    }
    setPendingTransfer(null);
    setRecipient(null);
    setIdempotencyKey("");
    setNotice("");
  }

  return (
    <section style={{ maxWidth: 980, margin: "2rem auto", display: "grid", gap: 22 }}>
      <section style={{ padding: "clamp(20px,4vw,30px)", borderRadius: 22, background: "linear-gradient(135deg,#101a36,#24345c)", color: "#fff", border: "1px solid rgba(220,190,130,.35)", boxShadow: "0 18px 45px rgba(5,12,32,.2)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div><span style={{ color: "#dfc58f", fontSize: 11, fontWeight: 800, letterSpacing: 1.5 }}>PORTEFEUILLE MERKORA</span><h1 style={{ margin: "8px 0 0", fontSize: "clamp(25px,4vw,36px)" }}>Mes crédits GDJ</h1></div>
          <span style={{ borderRadius: 999, padding: "7px 12px", background: "rgba(255,255,255,.1)", fontSize: 11 }}>{loading ? "Chargement…" : statusLabel}</span>
        </div>
        {loading ? <p style={{ opacity: .75, marginTop: 28 }}>Chargement du solde…</p> : summary ? <>
          <p style={{ margin: "24px 0 5px", color: "#c5cddd", fontSize: 12 }}>Solde disponible</p>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <strong style={{ fontSize: "clamp(34px,7vw,54px)", letterSpacing: -1 }}>{showBalance ? gdj(summary.balance.available_gdj) : "••••••"} <span style={{ color: "#dfc58f", fontSize: 17 }}>GDJ</span></strong>
            <button type="button" onClick={() => setShowBalance(value => !value)} aria-label={showBalance ? "Masquer le solde" : "Afficher le solde"} style={{ border: "1px solid rgba(255,255,255,.25)", borderRadius: 999, background: "transparent", color: "#fff", padding: "8px 12px", cursor: "pointer" }}>{showBalance ? "Masquer" : "Afficher"}</button>
          </div>
          <p style={{ margin: "4px 0 0", color: "#c5cddd", fontSize: 13 }}>Équivalent indicatif : {showBalance ? fcfa(summary.balance.available_gdj / 4) : "••••"} FCFA</p>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginTop: 26, paddingTop: 18, borderTop: "1px solid rgba(255,255,255,.15)", fontSize: 12, color: "#d4dbea" }}>
            <span>Réservés : <strong>{showBalance ? gdj(summary.balance.reserved_gdj) : "•••"} GDJ</strong></span>
            <span>Dépensés : <strong>{showBalance ? gdj(summary.balance.spent_gdj) : "•••"} GDJ</strong></span>
            <span>Reçus : <strong>{showBalance ? gdj(summary.balance.received_gdj) : "•••"} GDJ</strong></span>
          </div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, margin: "18px 0 0", paddingTop: 14, borderTop: "1px solid rgba(255,255,255,.12)" }}><div style={{ minWidth: 0, flex: "1 1 190px" }}><span style={{ display: "block", color: "#c5cddd", fontSize: 10 }}>TON NUMÉRO DE PORTEFEUILLE GDJ</span><strong style={{ display: "block", marginTop: 5, color: "#fff", letterSpacing: 1.5, fontSize: 16, overflowWrap: "anywhere" }}>{summary.wallet.wallet_number}</strong></div><button type="button" onClick={() => void navigator.clipboard.writeText(summary.wallet.wallet_number).then(() => setWalletNumberCopied(true)).catch(() => setError("Copie indisponible sur cet appareil."))} style={{ border: "1px solid rgba(255,255,255,.25)", borderRadius: 9, padding: "9px 12px", background: "rgba(255,255,255,.08)", color: "#fff", fontSize: 11, fontWeight: 800 }}>{walletNumberCopied ? "Copié" : "Copier le numéro"}</button></div>
          {summary.credited_by_source && Object.keys(summary.credited_by_source).length > 0 && <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,.15)" }}>
            <p style={{ margin: "0 0 8px", color: "#dfc58f", fontSize: 10, fontWeight: 800, letterSpacing: 1 }}>TOTAL DES CRÉDITS REÇUS PAR ORIGINE</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "7px 18px", color: "#d4dbea", fontSize: 11 }}>
              {Object.entries(summary.credited_by_source).map(([source, value]) => <span key={source}>{sourceLabels[source] ?? source} : <strong>{showBalance ? gdj(value) : "•••"} GDJ</strong></span>)}
            </div>
          </div>}
        </> : <div style={{ marginTop: 22, padding: 16, borderRadius: 14, background: "rgba(255,255,255,.08)", color: "#f3e8cb", fontSize: 13, lineHeight: 1.7 }}>{error || "Le portefeuille n'est pas disponible."}</div>}
        {summary && <button type="button" onClick={() => void refresh()} disabled={loading} style={{ marginTop: 18, border: "1px solid rgba(255,255,255,.25)", borderRadius: 10, padding: "9px 13px", background: "transparent", color: "#fff", cursor: "pointer" }}>Actualiser le solde</button>}
      </section>

      <section style={{ padding: "clamp(18px,3vw,26px)", borderRadius: 18, border: "1px solid #dce6ec", background: "#fff", color: "#173b4b" }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 21 }}>Envoyer des GDJ</h2>
        <p style={{ margin: "0 0 18px", color: "#687f8d", fontSize: 13, lineHeight: 1.6 }}>Le destinataire doit être identifié avant confirmation. Il reçoit le montant annoncé ; les frais sont ajoutés au débit de ton portefeuille.</p>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(120px,.45fr)", gap: 12 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 12, fontWeight: 700 }}>Numéro du portefeuille destinataire
            <input value={walletNumber} disabled={Boolean(pendingTransfer?.submitted)} onChange={event => { setWalletNumber(event.target.value.toUpperCase()); resetRecipient(); }} placeholder="GABCDE D1234J" autoComplete="off" maxLength={14} autoCapitalize="characters" style={{ minWidth: 0, padding: 12, border: "1px solid #cbd9e0", borderRadius: 9, font: "inherit" }} />
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 12, fontWeight: 700 }}>Montant envoyé (GDJ)
            <input type="number" min="10" step="1" value={amount} disabled={Boolean(pendingTransfer?.submitted)} onChange={event => { setAmount(event.target.value); resetRecipient(); }} style={{ minWidth: 0, padding: 12, border: "1px solid #cbd9e0", borderRadius: 9, font: "inherit" }} />
          </label>
        </div>
        <button type="button" onClick={() => void lookupRecipient()} disabled={busy || !isGdjWalletReference(walletNumber) || !validAmount || !summary || summary.wallet.status !== "active"} style={{ marginTop: 14, border: 0, borderRadius: 9, padding: "12px 17px", background: "#173e57", color: "#fff", fontWeight: 800, cursor: "pointer", opacity: busy ? .6 : 1 }}>Vérifier le destinataire</button>
        {(recipient || pendingTransfer?.submitted) && <div style={{ marginTop: 18, padding: 16, borderRadius: 13, background: "#f3f8f6", border: "1px solid #cce2d6" }}>
          <p style={{ margin: 0, color: "#17634f", fontSize: 11, fontWeight: 800, letterSpacing: .6 }}>DESTINATAIRE IDENTIFIÉ</p>
          <strong style={{ display: "block", marginTop: 6, color: "#173b4b", fontSize: 18 }}>{recipient?.display_name ?? "Destinataire en cours de vérification"}</strong>
          <span style={{ color: "#647d88", fontSize: 12 }}>{recipient?.wallet_number ?? pendingTransfer?.recipientWalletNumber}</span>
          <div style={{ display: "grid", gap: 7, marginTop: 16, paddingTop: 14, borderTop: "1px solid #d9e9e0", fontSize: 13 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span>Montant reçu</span><strong>{gdj(amountValue)} GDJ</strong></div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span>Frais de transfert</span><strong>{gdj(fee)} GDJ</strong></div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, paddingTop: 8, borderTop: "1px solid #d9e9e0" }}><span>Total débité</span><strong>{gdj(totalDebit)} GDJ</strong></div>
            {summary && <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span>Solde après transfert</span><strong>{gdj(summary.balance.available_gdj - totalDebit)} GDJ</strong></div>}
          </div>
          {!canAfford && <p style={{ color: "#a33b36", fontSize: 12 }}>Solde insuffisant pour couvrir le montant et les frais.</p>}
          <button type="button" onClick={() => void sendTransfer()} disabled={busy || !canAfford} style={{ marginTop: 15, width: "100%", border: 0, borderRadius: 9, padding: 13, background: canAfford ? "#176b58" : "#9ba9ae", color: "#fff", fontWeight: 800, cursor: canAfford ? "pointer" : "not-allowed" }}>{busy ? "Traitement…" : pendingTransfer?.submitted ? "Réessayer / vérifier le statut" : "Confirmer le transfert"}</button>
          <p style={{ margin: "10px 0 0", color: "#6d8088", fontSize: 10, lineHeight: 1.5 }}>{pendingTransfer?.submitted ? "Cette opération est verrouillée jusqu’à confirmation. Même après fermeture du téléphone, la reprise réutilisera la même clé ; ne modifie pas le destinataire ni le montant." : "La confirmation est définitive. La clé de sécurité est conservée sur cet appareil avant l’envoi pour permettre une reprise sûre."}</p>
        </div>}
        {error && <p role="alert" style={{ marginTop: 14, color: "#a33b36", fontSize: 12 }}>{error}</p>}
        {notice && <p role="status" style={{ marginTop: 14, color: "#176b58", fontSize: 12 }}>{notice}</p>}
      </section>

      <section style={{ padding: "clamp(18px,3vw,26px)", borderRadius: 18, border: "1px solid #dce6ec", background: "#fff", color: "#173b4b" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><h2 style={{ margin: 0, fontSize: 21 }}>Historique récent</h2><span style={{ color: "#748994", fontSize: 11 }}>50 dernières écritures maximum</span></div>
        {!summary || summary.recent_entries.length === 0 ? <p style={{ color: "#718692", fontSize: 13 }}>Aucune opération GDJ enregistrée pour le moment.</p> : <div style={{ display: "grid", marginTop: 12 }}>
          {summary.recent_entries.map(entry => {
            const incoming = ["credit", "release", "restore", "transfer_in"].includes(entry.entry_kind);
            const value = entryAmount(entry);
            const counterpart = typeof entry.metadata?.recipient_wallet_number === "string" ? entry.metadata.recipient_wallet_number : typeof entry.metadata?.sender_wallet_number === "string" ? entry.metadata.sender_wallet_number : "";
            return <article key={entry.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, padding: "13px 0", borderTop: "1px solid #edf1f3" }}>
              <div style={{ minWidth: 0 }}><strong style={{ display: "block", fontSize: 13 }}>{entry.entry_kind === "credit" && entry.credit_source ? `Crédit · ${sourceLabels[entry.credit_source] ?? entry.credit_source}` : labels[entry.entry_kind] ?? "Opération GDJ"}</strong><span style={{ display: "block", marginTop: 4, color: "#7a8c95", fontSize: 10 }}>{new Date(entry.created_at).toLocaleString("fr-FR")}{counterpart ? ` · ${counterpart}` : ""}</span>{entry.entry_kind === "transfer_out" && <span style={{ display: "block", color: "#7a8c95", fontSize: 10 }}>Frais : {gdj((entry.fee_half_gdj ?? 0) / 2)} GDJ</span>}</div>
              <strong style={{ flexShrink: 0, color: incoming ? "#176b58" : "#334f5b", fontSize: 14 }}>{incoming ? "+" : "−"}{gdj(value)} GDJ</strong>
            </article>;
          })}
        </div>}
      </section>
    </section>
  );
}
