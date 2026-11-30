"use client";

import { useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function SecurityControls() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("La gestion des sessions est disponible.");

  async function revokeOtherSessions() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setStatus("Service de connexion indisponible."); return; }
    if (!window.confirm("Fermer les autres sessions MerKora ouvertes sur tes appareils ? Cette session restera connectée.")) return;
    setBusy(true);
    setStatus("Fermeture des autres sessions…");
    try {
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw error;
      setStatus("Les jetons de renouvellement des autres sessions ont été révoqués. Les jetons d'accès déjà émis peuvent rester valides jusqu'à leur expiration.");
    } catch {
      setStatus("Impossible de fermer les autres sessions. Réessaie.");
    } finally { setBusy(false); }
  }

  async function signOutEverywhere() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setStatus("Service de connexion indisponible."); return; }
    if (!window.confirm("Fermer toutes les sessions, y compris celle-ci ? Tu devras te reconnecter.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) throw error;
      window.location.assign("/auth");
    } catch {
      setStatus("La fermeture globale des sessions a échoué. Réessaie.");
      setBusy(false);
    }
  }

  return <div className="mk-account-setting-list" style={{ padding: 16, display: "grid", gap: 12 }}>
    <p style={{ margin: 0, color: "#58788b", fontSize: 13 }}>
      Supabase ne fournit pas ici une liste fiable des appareils individuels. Tu peux toutefois révoquer les autres sessions ou fermer toutes les sessions du compte.
    </p>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
      <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => void revokeOtherSessions()}>Fermer les autres sessions</button>
      <button type="button" className="mk-secondary-button" disabled={busy} onClick={() => void signOutEverywhere()}>Fermer toutes les sessions</button>
    </div>
    <p role="status" aria-live="polite" style={{ margin: 0, color: "#58788b", fontSize: 12 }}>{status}</p>
    <p style={{ margin: 0, color: "#58788b", fontSize: 12 }}>La double authentification TOTP sera activée avec son écran de vérification à la connexion ; elle ne sera pas présentée comme active avant cette intégration complète.</p>
  </div>;
}
