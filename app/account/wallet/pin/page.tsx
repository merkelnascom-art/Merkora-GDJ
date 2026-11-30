"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";

export default function WalletPinSettingsPage() {
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void fetch("/api/wallet/pin", { cache: "no-store" }).then(async response => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible de vérifier le code portefeuille.");
      setConfigured(Boolean(body.status?.configured));
    }).catch(cause => setError(cause instanceof Error ? cause.message : "Service indisponible."))
      .finally(() => setLoading(false));
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!/^[0-9]{6}$/.test(newPin)) return setError("Le code doit contenir exactement six chiffres.");
    if (newPin !== confirmPin) return setError("Les deux nouveaux codes ne correspondent pas.");
    if (configured && !/^[0-9]{6}$/.test(currentPin)) return setError("Saisis ton code actuel à six chiffres.");
    setBusy(true);
    try {
      const response = await fetch("/api/wallet/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPin, currentPin: configured ? currentPin : null }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Impossible d'enregistrer le code.");
      setConfigured(true);
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      setNotice("Ton code portefeuille a été enregistré. Il sera demandé avant chaque opération de débit.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f5f7fb", color: "#17243b", padding: "24px 16px" }}>
      <div style={{ maxWidth: 900, margin: "0 auto", display: "grid", gap: 22 }}>
        <AccountWorkspaceNav active="/account/settings" />
        <header style={{ background: "#fff", border: "1px solid #e1e7ef", borderRadius: 18, padding: 24 }}>
          <span style={{ color: "#8c6d36", fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}>SÉCURITÉ FINANCIÈRE</span>
          <h1 style={{ margin: "8px 0", fontSize: 28 }}>Code confidentiel du portefeuille</h1>
          <p style={{ color: "#5e6c80", lineHeight: 1.7, margin: 0 }}>Ce code à six chiffres est distinct de ton mot de passe de connexion. Il protège les transferts, paiements de factures et opérations d'abonnement depuis ton portefeuille GDJ.</p>
          <p style={{ margin: "14px 0 0", fontWeight: 700 }}>{loading ? "Vérification…" : configured ? "Un code portefeuille est déjà configuré." : "Aucun code portefeuille n'est encore configuré."}</p>
        </header>

        <form onSubmit={submit} style={{ background: "#fff", border: "1px solid #e1e7ef", borderRadius: 18, padding: 24, display: "grid", gap: 16 }}>
          {configured && <label style={{ display: "grid", gap: 7, fontWeight: 700, fontSize: 13 }}>Code actuel
            <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={currentPin} onChange={e => setCurrentPin(e.target.value.replace(/\\D/g, "").slice(0, 6))} style={fieldStyle} />
          </label>}
          <label style={{ display: "grid", gap: 7, fontWeight: 700, fontSize: 13 }}>{configured ? "Nouveau code" : "Créer un code"}
            <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newPin} onChange={e => setNewPin(e.target.value.replace(/\\D/g, "").slice(0, 6))} style={fieldStyle} />
          </label>
          <label style={{ display: "grid", gap: 7, fontWeight: 700, fontSize: 13 }}>Confirmer le nouveau code
            <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\\D/g, "").slice(0, 6))} style={fieldStyle} />
          </label>
          {error && <p role="alert" style={{ color: "#a12d2d", margin: 0 }}>{error}</p>}
          {notice && <p role="status" style={{ color: "#176b58", margin: 0 }}>{notice}</p>}
          <button type="submit" disabled={busy || loading} style={{ border: 0, borderRadius: 10, padding: 14, background: "#172b4d", color: "#fff", fontWeight: 800, cursor: busy ? "wait" : "pointer" }}>{busy ? "Enregistrement…" : configured ? "Modifier mon code" : "Créer mon code portefeuille"}</button>
          <p style={{ color: "#68778a", fontSize: 12, lineHeight: 1.6, margin: 0 }}>Après cinq tentatives incorrectes, la vérification est temporairement bloquée pendant quinze minutes. Le code n'est jamais affiché ni conservé dans le navigateur.</p>
        </form>
        <footer><Link href="/account/settings" style={{ color: "#274f79", fontWeight: 700 }}>← Retour aux paramètres</Link></footer>
      </div>
    </main>
  );
}

const fieldStyle = { width: "100%", boxSizing: "border-box" as const, padding: 13, border: "1px solid #cbd5e1", borderRadius: 9, font: "inherit", letterSpacing: 6 };
