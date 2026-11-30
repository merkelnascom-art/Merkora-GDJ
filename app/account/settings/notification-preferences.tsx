"use client";

import { useEffect, useState } from "react";
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences } from "@/lib/merkora-core/notification-preferences";

const options: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  { key: "financial", label: "Alertes financières", description: "Paiements, transferts, recharges, reçus et mouvements GDJ." },
  { key: "security", label: "Alertes de sécurité", description: "Nouvelles connexions et activités sensibles. Les protections critiques restent actives." },
  { key: "projects", label: "Suivi des projets", description: "Évolution des dossiers, validations et demandes de précisions." },
  { key: "subscription", label: "Abonnement et échéances", description: "Rappels d'expiration, renouvellement et changement d'offre." },
  { key: "inApp", label: "Préférence du canal MerKora", description: "Enregistre ton choix pour le canal interne. La boîte de réception et la distribution des notifications seront activées séparément." },
];

export function NotificationPreferencesPanel() {
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [status, setStatus] = useState("Chargement des préférences…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/account/notification-preferences", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Chargement impossible.");
        if (active) { setPreferences(result.preferences); setStatus("Préférences chargées."); }
      })
      .catch((error: unknown) => { if (active) setStatus(error instanceof Error ? error.message : "Service indisponible."); });
    return () => { active = false; };
  }, []);

  async function save(next: NotificationPreferences) {
    const previous = preferences;
    setPreferences(next);
    setBusy(true);
    setStatus("Enregistrement…");
    try {
      const response = await fetch("/api/account/notification-preferences", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: next }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Enregistrement impossible.");
      setPreferences(result.preferences);
      setStatus("Préférences enregistrées sur ton compte.");
    } catch (error) {
      setPreferences(previous);
      setStatus(error instanceof Error ? error.message : "Enregistrement impossible.");
    } finally { setBusy(false); }
  }

  return <div className="mk-account-setting-list">
    {options.map((option) => <label className="mk-account-setting-row" key={option.key} style={{ cursor: busy ? "wait" : "pointer" }}>
      <span><strong>{option.label}</strong><p>{option.description}</p></span>
      <input aria-label={option.label} type="checkbox" checked={preferences[option.key]} disabled={busy}
        onChange={(event) => void save({ ...preferences, [option.key]: event.target.checked })}
        style={{ width: 19, height: 19, accentColor: "#168bc5", flex: "0 0 auto" }} />
    </label>)}
    <p role="status" aria-live="polite" style={{ padding: "10px 0", margin: 0, color: "#58788b", fontSize: 11 }}>{status}</p>
  </div>;
}
