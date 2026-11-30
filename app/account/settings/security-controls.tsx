"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type MfaFactor = { id: string; status: string; friendly_name?: string | null };
type SecurityEvent = { id: number; event_type: string; details: Record<string, unknown>; created_at: string };

export function SecurityControls() {
  const [busy, setBusy] = useState(false);
  const [sessionStatus, setSessionStatus] = useState("La gestion des sessions est disponible.");
  const [mfaStatus, setMfaStatus] = useState("Vérification de la double authentification…");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"idle" | "enroll" | "remove">("idle");
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [historyStatus, setHistoryStatus] = useState("Chargement de l'historique…");

  async function refreshFactors() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setMfaStatus("Service de connexion indisponible."); return; }
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) { setMfaStatus("Impossible de lire les facteurs de sécurité."); return; }
    const active = (data.totp as MfaFactor[]).find(item => item.status === "verified");
    setFactorId(active?.id ?? null);
    setMfaStatus(active ? "Double authentification TOTP activée." : "Double authentification non activée.");
  }

  useEffect(() => { void refreshFactors(); }, []);
  useEffect(() => {
    let active = true;
    fetch("/api/account/security-events", { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Historique indisponible.");
        if (active) { setEvents(result.events ?? []); setHistoryStatus("Historique chargé."); }
      })
      .catch(() => { if (active) setHistoryStatus("Historique indisponible."); });
    return () => { active = false; };
  }, []);

  async function revokeOtherSessions() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setSessionStatus("Service de connexion indisponible."); return; }
    if (!window.confirm("Fermer les autres sessions MerKora ouvertes sur tes appareils ? Cette session restera connectée.")) return;
    setBusy(true);
    setSessionStatus("Fermeture des autres sessions…");
    try {
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw error;
      setSessionStatus("Les jetons de renouvellement des autres sessions ont été révoqués. Les jetons d'accès déjà émis peuvent rester valides jusqu'à leur expiration.");
    } catch {
      setSessionStatus("Impossible de fermer les autres sessions. Réessaie.");
    } finally { setBusy(false); }
  }

  async function signOutEverywhere() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setSessionStatus("Service de connexion indisponible."); return; }
    if (!window.confirm("Fermer toutes les sessions, y compris celle-ci ? Tu devras te reconnecter.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) throw error;
      window.location.assign("/auth");
    } catch {
      setSessionStatus("La fermeture globale des sessions a échoué. Réessaie.");
      setBusy(false);
    }
  }

  async function beginEnrollment() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setMfaStatus("Service de connexion indisponible."); return; }
    setBusy(true);
    setMfaStatus("Préparation de la double authentification…");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "MerKora GDJ" });
      if (error) throw error;
      setPendingFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setCode("");
      setMode("enroll");
      setMfaStatus("Scanne le QR code avec ton application d'authentification, puis saisis le code généré.");
    } catch {
      setMfaStatus("Impossible de préparer la double authentification. Vérifie que le service MFA est activé.");
    } finally { setBusy(false); }
  }

  async function verifyEnrollment() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !pendingFactorId || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMfaStatus("Vérification du code…");
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: pendingFactorId });
      if (challengeError || !challenge) throw challengeError ?? new Error("Challenge indisponible.");
      const { error } = await supabase.auth.mfa.verify({ factorId: pendingFactorId, challengeId: challenge.id, code });
      if (error) throw error;
      setFactorId(pendingFactorId);
      setPendingFactorId(null);
      setQrCode("");
      setSecret("");
      setCode("");
      setMode("idle");
      setMfaStatus("Double authentification TOTP activée. Elle sera demandée à chaque nouvelle connexion.");
    } catch {
      setMfaStatus("Code incorrect ou expiré. Vérifie ton application et réessaie.");
    } finally { setBusy(false); }
  }

  async function removeFactor() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !factorId || !/^\d{6}$/.test(code)) return;
    if (!window.confirm("Désactiver la double authentification ? Tes prochaines connexions n'auront plus ce second contrôle.")) return;
    setBusy(true);
    setMfaStatus("Vérification avant désactivation…");
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
      if (challengeError || !challenge) throw challengeError ?? new Error("Challenge indisponible.");
      const { error: verifyError } = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.id, code });
      if (verifyError) throw verifyError;
      const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId });
      if (unenrollError) throw unenrollError;
      setFactorId(null);
      setCode("");
      setMode("idle");
      setMfaStatus("Double authentification désactivée.");
      await supabase.auth.refreshSession();
    } catch {
      setMfaStatus("Désactivation impossible. Vérifie le code et réessaie.");
    } finally { setBusy(false); }
  }

  return <div className="mk-account-setting-list" style={{ padding: 16, display: "grid", gap: 16 }}>
    <div style={{ display: "grid", gap: 8 }}>
      <strong>Double authentification (application TOTP)</strong>
      <p style={{ margin: 0, color: "#58788b", fontSize: 13 }}>
        Ajoute une application comme Google Authenticator, Microsoft Authenticator, Authy ou 1Password. MerKora demandera ensuite un code temporaire après le mot de passe ou le code e-mail administrateur.
      </p>
      <p role="status" aria-live="polite" style={{ margin: 0, fontSize: 13 }}>{mfaStatus}</p>
      {mode === "idle" && !factorId && <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => void beginEnrollment()}>Activer la double authentification</button>}
      {mode === "enroll" && <div style={{ display: "grid", gap: 10 }}>
        {qrCode && <img src={qrCode} alt="QR code de configuration TOTP MerKora" style={{ width: 190, maxWidth: "100%", background: "white", padding: 10, borderRadius: 12 }} />}
        <p style={{ margin: 0, color: "#58788b", fontSize: 12 }}>Si le scan ne fonctionne pas, saisis cette clé dans ton application : <strong style={{ overflowWrap: "anywhere" }}>{secret}</strong></p>
        <label style={{ display: "grid", gap: 6 }}>Code à six chiffres
          <input inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} placeholder="000000"
            onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" className="mk-continue-button" disabled={busy || code.length !== 6} onClick={() => void verifyEnrollment()}>Vérifier et activer</button>
          <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => { setMode("idle"); setPendingFactorId(null); setQrCode(""); setSecret(""); setCode(""); setMfaStatus("Activation annulée."); }}>Annuler</button>
        </div>
      </div>}
      {factorId && mode === "idle" && <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => { setMode("remove"); setCode(""); }}>Désactiver la double authentification</button>}
      {mode === "remove" && <div style={{ display: "grid", gap: 8 }}>
        <label style={{ display: "grid", gap: 6 }}>Confirme avec ton code TOTP
          <input inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} placeholder="000000"
            onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="mk-secondary-button" disabled={busy || code.length !== 6} onClick={() => void removeFactor()}>Confirmer la désactivation</button>
          <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => { setMode("idle"); setCode(""); }}>Annuler</button>
        </div>
      </div>}
    </div>
    <div style={{ borderTop: "1px solid rgba(60,90,110,.16)", paddingTop: 14, display: "grid", gap: 8 }}>
      <strong>Sessions et appareils</strong>
      <p style={{ margin: 0, color: "#58788b", fontSize: 13 }}>
        Supabase ne fournit pas ici une liste fiable des appareils individuels. Tu peux révoquer les autres sessions ou fermer toutes les sessions du compte.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => void revokeOtherSessions()}>Fermer les autres sessions</button>
        <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => void signOutEverywhere()}>Fermer toutes les sessions</button>
      </div>
      <p role="status" aria-live="polite" style={{ margin: 0, color: "#58788b", fontSize: 12 }}>{sessionStatus}</p>
    </div>
    <div style={{ borderTop: "1px solid rgba(60,90,110,.16)", paddingTop: 14, display: "grid", gap: 8 }}>
      <strong>Historique récent des changements du compte</strong>
      <p style={{ margin: 0, color: "#58788b", fontSize: 12 }}>Cet historique couvre les changements de préférences, de plafonds financiers et les demandes de fermeture enregistrés par la base. Il ne constitue pas une liste complète des connexions ou des appareils.</p>
      {events.length ? <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
        {events.map(event => <li key={event.id} style={{ fontSize: 13 }}>
          <strong>{({
            account_closure_requested: "Demande de fermeture envoyée",
            account_closure_reviewed: "Demande de fermeture examinée",
            financial_limits_updated: "Plafonds financiers modifiés",
            notification_preferences_updated: "Préférences de notification modifiées",
          } as Record<string, string>)[event.event_type] ?? event.event_type}</strong>
          <span style={{ color: "#58788b" }}> · {new Date(event.created_at).toLocaleString()}</span>
          {event.event_type === "account_closure_reviewed" && typeof event.details.status === "string" ? <span> · {event.details.status}</span> : null}
        </li>)}
      </ul> : <p style={{ margin: 0, color: "#58788b", fontSize: 13 }}>Aucun changement enregistré pour le moment.</p>}
      <p role="status" aria-live="polite" style={{ margin: 0, color: "#58788b", fontSize: 12 }}>{historyStatus}</p>
    </div>
  </div>;
}
