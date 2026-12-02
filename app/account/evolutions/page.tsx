"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
import { WalletBalanceBadge } from "@/components/wallet/wallet-balance-badge";

type Project = { id: string; project_id: string; project_title: string; created_at: string };
type Tariff = { id: string; rule_key: string; label: string; description: string | null; capability_id: string; billing_mode: string; unit_price_xof: number; unit_label: string };
type Selection = Record<string, number>;

const money = (value: number) => new Intl.NumberFormat("fr-FR").format(value);
const category = (key: string) => key.startsWith("EVOL-SPACE") ? "Espaces et interfaces"
  : key.startsWith("EVOL-ROLE") ? "Utilisateurs et permissions"
  : key.startsWith("EVOL-COMM") || key.startsWith("EVOL-PAYMENT") ? "Intégrations"
  : key.startsWith("EVOL-NOTIF") ? "Communication"
  : key.startsWith("EVOL-RULE") ? "Automatisations et règles métier"
  : "Design et maquettes";

export default function ProjectEvolutionsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tariffs, setTariffs] = useState<Tariff[]>([]);
  const [projectId, setProjectId] = useState("");
  const [selections, setSelections] = useState<Selection>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/client/evolutions", { cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? "Le catalogue d’évolutions est indisponible.");
        if (!active) return;
        const projectRows = Array.isArray(body.projects) ? body.projects as Project[] : [];
        setProjects(projectRows);
        setTariffs(Array.isArray(body.tariffs) ? body.tariffs as Tariff[] : []);
        setProjectId(projectRows[0]?.id ?? "");
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Erreur de chargement."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const grouped = useMemo(() => {
    const groups = new Map<string, Tariff[]>();
    for (const tariff of tariffs) {
      const key = category(tariff.rule_key);
      groups.set(key, [...(groups.get(key) ?? []), tariff]);
    }
    return [...groups.entries()];
  }, [tariffs]);

  const total = useMemo(() => tariffs.reduce((sum, tariff) => sum + tariff.unit_price_xof * (selections[tariff.id] ?? 0), 0), [tariffs, selections]);
  const selectedCount = Object.values(selections).reduce((sum, quantity) => sum + (quantity > 0 ? 1 : 0), 0);

  function changeQuantity(id: string, next: number) {
    setSelections(current => {
      const updated = { ...current };
      if (next <= 0) delete updated[id];
      else updated[id] = Math.min(100, Math.max(1, Math.floor(next)));
      return updated;
    });
  }

  async function submit() {
    if (!projectId || selectedCount === 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/client/evolutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentRequestId: projectId,
          selections: Object.entries(selections).map(([tariffRuleId, quantity]) => ({ tariffRuleId, quantity })),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La demande d’évolution n’a pas pu être transmise.");
      setNotice(String(body.message ?? "Demande transmise à l’administration."));
      setSelections({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erreur de transmission.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mk-v2-page" style={{ minHeight: "100vh", padding: "2rem", color: "#f8f5ff" }}>
      <header className="mk-header">
        <Link className="mk-brand" href="/"><span className="mk-brand-mark">M</span><span><strong>MerKora</strong><small>ESPACE CLIENT · ÉVOLUTIONS</small></span></Link>
        <WalletBalanceBadge />
        <Link className="mk-back-link" href="/account">Mon compte</Link>
      </header>
      <AccountWorkspaceNav active="/account/evolutions" />
      <section style={{ maxWidth: 1040, margin: "2.5rem auto" }}>
        <span className="mk-eyebrow"><span /> CATALOGUE D’ÉVOLUTIONS</span>
        <h1 style={{ fontSize: "clamp(2rem,5vw,3.2rem)" }}>Fais évoluer tes projets.</h1>
        <p style={{ maxWidth: 760, opacity: .78, lineHeight: 1.7 }}>Choisis des fonctions supplémentaires pour un projet déjà commandé. Les tarifs sont ceux du catalogue PCTD. Ta sélection devient une demande de devis complémentaire ; rien n’est débité à cette étape.</p>
        {loading && <p>Chargement des projets et du catalogue…</p>}
        {!loading && projects.length === 0 && <article style={{ padding: 20, borderRadius: 14, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.12)" }}>
          <strong>Aucun projet commandé disponible.</strong>
          <p style={{ opacity: .75, fontSize: 13 }}>Le catalogue d’évolutions s’ouvre après la commande d’un projet et la confirmation de son paiement ou de son droit d’abonnement.</p>
          <Link className="mk-secondary-button" href="/projects">Voir mes projets</Link>
        </article>}
        {!loading && projects.length > 0 && <>
          <label style={{ display: "grid", gap: 8, maxWidth: 600, margin: "22px 0", fontSize: 12, fontWeight: 800 }}>
            Projet à faire évoluer
            <select value={projectId} onChange={event => setProjectId(event.target.value)} style={{ padding: 13, borderRadius: 9, border: "1px solid rgba(255,255,255,.2)", background: "#14223a", color: "#fff" }}>
              {projects.map(project => <option key={project.id} value={project.id}>{project.project_title}</option>)}
            </select>
          </label>
          {grouped.map(([name, entries]) => <section key={name} style={{ marginTop: 20 }}>
            <h2 style={{ fontSize: 18 }}>{name}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
              {entries.map(tariff => {
                const quantity = selections[tariff.id] ?? 0;
                return <article key={tariff.id} style={{ padding: 16, borderRadius: 13, border: "1px solid rgba(255,255,255,.13)", background: "rgba(255,255,255,.055)" }}>
                  <strong>{tariff.label}</strong>
                  <p style={{ minHeight: 38, opacity: .7, fontSize: 11, lineHeight: 1.5 }}>{tariff.description}</p>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 5, margin: "12px 0" }}>
                    <strong style={{ fontSize: 20 }}>{money(tariff.unit_price_xof)} FCFA</strong>
                    <span style={{ opacity: .65, fontSize: 10 }}>/{tariff.unit_label}</span>
                  </div>
                  {quantity === 0
                    ? <button type="button" onClick={() => changeQuantity(tariff.id, 1)} style={{ padding: "9px 12px", border: "1px solid rgba(255,255,255,.25)", borderRadius: 8, background: "transparent", color: "#fff", fontWeight: 800 }}>Ajouter</button>
                    : <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button type="button" onClick={() => changeQuantity(tariff.id, quantity - 1)} aria-label="Diminuer la quantité" style={{ padding: "7px 11px", borderRadius: 7 }}>−</button>
                        <strong>{quantity}</strong>
                        <button type="button" onClick={() => changeQuantity(tariff.id, quantity + 1)} aria-label="Augmenter la quantité" style={{ padding: "7px 11px", borderRadius: 7 }}>+</button>
                        <button type="button" onClick={() => changeQuantity(tariff.id, 0)} style={{ marginLeft: "auto", padding: "7px 9px", border: 0, background: "transparent", color: "#f5a5a5" }}>Retirer</button>
                      </div>}
                </article>;
              })}
            </div>
          </section>)}
          <section style={{ position: "sticky", bottom: 12, marginTop: 24, padding: 16, borderRadius: 14, background: "#f4f0ff", color: "#1b2440", boxShadow: "0 8px 32px rgba(0,0,0,.22)" }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
              <div><strong>{selectedCount} évolution(s) sélectionnée(s)</strong><p style={{ margin: "4px 0 0", fontSize: 10, opacity: .7 }}>Estimation hors éventuelles lignes récurrentes futures ; l’administration validera le devis final.</p></div>
              <strong style={{ fontSize: 20 }}>{money(total)} FCFA</strong>
              <button type="button" onClick={() => void submit()} disabled={busy || !projectId || selectedCount === 0} style={{ padding: "12px 16px", border: 0, borderRadius: 9, background: "#5d48a8", color: "#fff", fontWeight: 900 }}>{busy ? "Transmission…" : "Rassembler mes modifications"}</button>
            </div>
          </section>
        </>}
        {error && <p role="alert" style={{ marginTop: 16, color: "#ffb5a9", fontSize: 12 }}>{error}</p>}
        {notice && <p role="status" style={{ marginTop: 16, color: "#9ce4bd", fontSize: 12 }}>{notice}</p>}
      </section>
    </main>
  );
}
