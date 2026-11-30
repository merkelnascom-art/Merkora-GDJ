"use client";

import { useEffect, useState } from "react";

export function FinancialLimitsPanel() {
  const [single, setSingle] = useState("");
  const [daily, setDaily] = useState("");
  const [status, setStatus] = useState("Chargement des plafonds…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/account/financial-limits", { cache: "no-store" })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Chargement impossible.");
        if (active) {
          setSingle(result.maxSingleOutflowGdj == null ? "" : String(result.maxSingleOutflowGdj));
          setDaily(result.dailyOutflowLimitGdj == null ? "" : String(result.dailyOutflowLimitGdj));
          setStatus("Plafonds chargés.");
        }
      })
      .catch(error => { if (active) setStatus(error instanceof Error ? error.message : "Service indisponible."); });
    return () => { active = false; };
  }, []);

  async function save() {
    setBusy(true);
    setStatus("Enregistrement et activation des contrôles…");
    try {
      const parse = (value: string) => value.trim() === "" ? null : Number(value);
      const body = { maxSingleOutflowGdj: parse(single), dailyOutflowLimitGdj: parse(daily) };
      const response = await fetch("/api/account/financial-limits", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Enregistrement impossible.");
      setSingle(result.maxSingleOutflowGdj == null ? "" : String(result.maxSingleOutflowGdj));
      setDaily(result.dailyOutflowLimitGdj == null ? "" : String(result.dailyOutflowLimitGdj));
      setStatus("Plafonds enregistrés et contrôlés côté base de données.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Enregistrement impossible.");
    } finally { setBusy(false); }
  }

  return <div className="mk-account-setting-list" style={{ padding: 16, display: "grid", gap: 14 }}>
    <p style={{ margin: 0, color: "#58788b", fontSize: 13 }}>
      Les montants sont exprimés en GDJ. Le cumul quotidien est calculé en UTC. Les dépenses, transferts sortants et réservations actives sont pris en compte ; une réservation libérée ne consomme plus le plafond. Laisse un champ vide si tu ne souhaites pas fixer ce plafond.
    </p>
    <label style={{ display: "grid", gap: 6 }}>
      <strong>Plafond par opération (GDJ)</strong>
      <input type="number" min="0.5" max="1000000000" step="0.5" inputMode="decimal" value={single}
        onChange={event => setSingle(event.target.value)} disabled={busy} placeholder="Ex. 500" />
    </label>
    <label style={{ display: "grid", gap: 6 }}>
      <strong>Plafond quotidien cumulé (GDJ)</strong>
      <input type="number" min="0.5" max="1000000000" step="0.5" inputMode="decimal" value={daily}
        onChange={event => setDaily(event.target.value)} disabled={busy} placeholder="Ex. 2 000" />
    </label>
    <button type="button" className="mk-continue-button" onClick={() => void save()} disabled={busy}>
      {busy ? "Enregistrement…" : "Enregistrer mes plafonds"} <span>→</span>
    </button>
    <p role="status" aria-live="polite" style={{ margin: 0, color: "#58788b", fontSize: 12 }}>{status}</p>
  </div>;
}
