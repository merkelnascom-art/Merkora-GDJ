"use client";

import { useEffect, useState } from "react";

type PrivacySummary = {
  email: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  displayName: string | null;
  role: string;
  providers: { provider: string; createdAt: string | null }[];
  closureRequest: { id: string; status: string; reason: string; requested_at: string; resolved_at: string | null; admin_note: string } | null;
};

export function PrivacyControls() {
  const [summary, setSummary] = useState<PrivacySummary | null>(null);
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState("Chargement des informations…");
  const [busy, setBusy] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [issuedCode, setIssuedCode] = useState("");
  const [verified, setVerified] = useState(false);

  async function load() {
    const response = await fetch("/api/account/privacy", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Chargement impossible.");
    setSummary(result);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/account/privacy", { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Chargement impossible.");
        if (active) { setSummary(result); setStatus("Informations chargées."); }
      })
      .catch(error => { if (active) setStatus(error instanceof Error ? error.message : "Service indisponible."); });
    return () => { active = false; };
  }, []);

  async function issueClosureCode() {
    setBusy(true); setStatus("Génération du code sécurisé…"); setVerified(false);
    try {
      const response = await fetch("/api/account/closure-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "issue" }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Code indisponible.");
      setIssuedCode(result.code); setVerificationCode("");
      setStatus(result.message || "Code généré.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Code indisponible."); }
    finally { setBusy(false); }
  }

  async function verifyClosureCode() {
    setBusy(true); setStatus("Vérification du code…");
    try {
      const response = await fetch("/api/account/closure-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify", code: verificationCode }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Vérification impossible.");
      setVerified(true); setIssuedCode(""); setStatus(result.message || "Code vérifié.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Vérification impossible."); }
    finally { setBusy(false); }
  }

  async function requestClosure() {
    if (!verified) { setStatus("Vérifie d'abord le code affiché dans ton espace."); return; }
    if (!window.confirm("Confirmer l'envoi d'une demande de fermeture ? Le compte ne sera pas supprimé automatiquement. L'équipe MerKora devra examiner la demande.")) return;
    setBusy(true);
    setStatus("Transmission de la demande…");
    try {
      const response = await fetch("/api/account/closure-request", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Demande impossible.");
      setReason("");
      setVerified(false);
      setVerificationCode("");
      setIssuedCode("");
      await load();
      setStatus(result.message || "Demande transmise.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Demande impossible.");
    } finally { setBusy(false); }
  }

  const date = (value: string | null) => value ? new Date(value).toLocaleString() : "Non disponible";
  return <div className="mk-account-setting-list" style={{ padding: 16, display: "grid", gap: 14 }}>
    <div>
      <strong>Informations personnelles enregistrées</strong>
      <p style={{ margin: "6px 0", color: "#58788b", fontSize: 13 }}>Compte : {summary?.email ?? "Chargement…"} · Nom : {summary?.displayName || "Non renseigné"}</p>
      <p style={{ margin: "6px 0", color: "#58788b", fontSize: 13 }}>Création : {date(summary?.createdAt ?? null)} · Dernière connexion connue : {date(summary?.lastSignInAt ?? null)}</p>
      <p style={{ margin: "6px 0", color: "#58788b", fontSize: 13 }}>Méthodes d'identité liées : {summary?.providers.map(item => item.provider).join(", ") || "Aucune information fournie par le fournisseur d'identité"}</p>
    </div>
    <a className="mk-account-setting-action" href="/api/account/export">Exporter une copie de mes données (JSON) →</a>
    <div style={{ borderTop: "1px solid rgba(60,90,110,.16)", paddingTop: 14 }}>
      <strong>Demander la fermeture du compte</strong>
      <p style={{ margin: "6px 0 10px", color: "#58788b", fontSize: 13 }}>La demande sera examinée par l'équipe. Les données et historiques financiers ne sont pas supprimés automatiquement ; les obligations de conservation seront vérifiées.</p>
      {summary?.closureRequest && <p style={{ margin: "8px 0", fontSize: 13 }}>Dernière demande : <strong>{summary.closureRequest.status}</strong> · {date(summary.closureRequest.requested_at)}</p>}
      {!verified && <div style={{ display: "grid", gap: 8, margin: "10px 0" }}>
        <button type="button" className="mk-secondary-button" onClick={() => void issueClosureCode()} disabled={busy}>Générer mon code de vérification</button>
        {issuedCode && <div style={{ padding: 14, borderRadius: 12, background: "#eef4ff", border: "1px solid #cbdcff" }}>
          <strong>Ton code MerKora : <span style={{ letterSpacing: 4, fontSize: 20 }}>{issuedCode}</span></strong>
          <p style={{ margin: "6px 0", fontSize: 12 }}>Ce code est affiché uniquement dans ton espace connecté. Il expire dans 10 minutes et ne peut être utilisé qu'une fois.</p>
          <label style={{ display: "grid", gap: 6 }}>Saisis le code pour le vérifier
            <input value={verificationCode} onChange={event => setVerificationCode(event.target.value.replace(/\\D/g, "").slice(0, 6))} inputMode="numeric" maxLength={6} placeholder="000000" style={{ padding: 10, borderRadius: 8 }} />
          </label>
          <button type="button" className="mk-secondary-button" onClick={() => void verifyClosureCode()} disabled={busy || verificationCode.length !== 6}>Vérifier le code</button>
        </div>}
      </div>}
      {verified && <p style={{ color: "#16834b", fontWeight: 700 }}>✓ Code vérifié. Tu peux transmettre ta demande.</p>}
      <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={1200} rows={3} disabled={busy}
        placeholder="Motif facultatif de ta demande" style={{ width: "100%", padding: 12, borderRadius: 10 }} />
      <button type="button" className="mk-secondary-button" onClick={() => void requestClosure()} disabled={busy || !verified || summary?.closureRequest?.status === "requested" || summary?.closureRequest?.status === "reviewing" || summary?.closureRequest?.status === "approved"}>
        {busy ? "Envoi…" : "Confirmer ma demande de fermeture"}
      </button>
    </div>
    <p role="status" aria-live="polite" style={{ margin: 0, color: "#58788b", fontSize: 12 }}>{status}</p>
  </div>;
}
