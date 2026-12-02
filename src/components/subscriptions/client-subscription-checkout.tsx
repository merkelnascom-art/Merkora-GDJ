"use client";

import { useEffect, useMemo, useState } from "react";
import { SUBSCRIPTION_PLANS, type SubscriptionPlanId } from "@/lib/subscriptions/entitlements";

type BillingPeriod = "monthly" | "yearly";
type SubscriptionRow = {
  id: string;
  organization_id: string | null;
  plan_id: SubscriptionPlanId;
  billing_period: BillingPeriod;
  status: string;
  price_xof: number;
  price_gdj: number;
  initial_bonus_gdj: number;
  renewal_base_gdj: number;
  renewal_loyalty_gdj: number;
  grace_days: number;
  auto_renew_enabled: boolean;
  expires_at: string | null;
  grace_until: string | null;
  project_order_quota?: { limit: number; used: number; remaining: number; period_started_at: string };
  mockup_quota?: { limit: number; used: number; remaining: number; perProjectLimit: number; totalUsed: number; projects: Array<{ project_id: string; used: number; remaining: number; limit: number }>; tier: string; maxProjectComplexity: string; modificationsPerProject: number; period_started_at: string };
};

type PlanRuleRow = { plan_id: string; project_order_quota: number; mockups_per_project: number; modifications_per_project: number; is_active: boolean };

const money = (value: number) => new Intl.NumberFormat("fr-FR").format(value);
const planName: Record<SubscriptionPlanId, string> = {
  decouverte: "Découverte",
  essentiel: "Essentiel",
  createur: "Créateur",
  organisation: "Organisation",
};

export function ClientSubscriptionCheckout() {
  const [subscription, setSubscription] = useState<SubscriptionRow | null>(null);
  const [planRules, setPlanRules] = useState<Record<string, PlanRuleRow>>({});
  const [planId, setPlanId] = useState<Exclude<SubscriptionPlanId, "decouverte">>("essentiel");
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [organizationName, setOrganizationName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [renewConfirmed, setRenewConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [authenticated, setAuthenticated] = useState(true);
  const [walletPin, setWalletPin] = useState("");

  async function refresh() {
    const response = await fetch("/api/client/subscriptions", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      setAuthenticated(false);
      setSubscription(null);
      return;
    }
    if (!response.ok) throw new Error(body.error ?? "État de l'abonnement indisponible.");
    setAuthenticated(true);
    setSubscription(body.subscription as SubscriptionRow | null);
    setPlanRules(Object.fromEntries((Array.isArray(body.plan_rules) ? body.plan_rules : []).map((row: PlanRuleRow) => [row.plan_id, row])));
  }

  useEffect(() => {
    let active = true;
    fetch("/api/client/subscriptions", { cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401) {
          if (active) setAuthenticated(false);
          return;
        }
        if (!response.ok) throw new Error(body.error ?? "État de l'abonnement indisponible.");
        if (active) {
          setAuthenticated(true);
          setSubscription(body.subscription as SubscriptionRow | null);
          setPlanRules(Object.fromEntries((Array.isArray(body.plan_rules) ? body.plan_rules : []).map((row: PlanRuleRow) => [row.plan_id, row])));
        }
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Erreur de chargement."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const plan = SUBSCRIPTION_PLANS[planId];
  const planRule = planRules[planId];
  const projectOrderLimit = planRule?.project_order_quota ?? plan.projectOrdersPerPeriod;
  const mockupsPerProject = planRule?.mockups_per_project ?? plan.mockupsPerProject;
  const modificationsPerProject = planRule?.modifications_per_project ?? plan.includedModificationsPerProject;
  const priceXof = plan.priceXof[period];
  const priceGdj = priceXof * 4;
  const initialBonus = plan.initialBonusGdj;
  const renewalBonus = period === "monthly" ? plan.renewalBaseGdj + plan.renewalLoyaltyGdj : 0;
  const expiry = subscription?.expires_at ? new Date(subscription.expires_at) : null;
  const isExpired = Boolean(expiry && expiry.getTime() <= Date.now());
  const isPaidPlan = Boolean(subscription && subscription.plan_id !== "decouverte");
  const canRenew = Boolean(isPaidPlan && isExpired && !["cancelled", "suspended"].includes(subscription?.status ?? ""));
  const canPurchase = !isPaidPlan;
  const statusLabel = subscription?.status === "active" ? "Actif"
    : subscription?.status === "grace_period" ? "Période de grâce"
    : subscription?.status === "pending_admin_review" ? "En attente de décision administrative"
    : subscription?.status === "suspended" ? "Suspendu par l’administration"
    : subscription?.status === "cancelled" ? "Résilié" : "Non défini";

  const summary = useMemo(() => [
    ["Prix de la période", money(priceXof) + " FCFA"],
    ["Débit portefeuille", money(priceGdj) + " GDJ"],
    ["Bonus initial crédité après paiement", money(initialBonus) + " GDJ"],
    ["Bonus au renouvellement", renewalBonus ? money(renewalBonus) + " GDJ" : "Non appliqué à l'annuel"],
    ["Projets commandables inclus", money(projectOrderLimit)],
    ["Maquettes incluses", money(mockupsPerProject) + " par projet"],
    ["Modifications incluses", money(modificationsPerProject) + " par projet"],
    ["Niveau de maquette", plan.mockupTier === "simple" ? "Simple" : plan.mockupTier === "creator" ? "Créateur" : "Organisation"],
    ["Complexité projet", plan.maxProjectComplexity === "simple" ? "Simple" : plan.maxProjectComplexity === "standard" ? "Standard" : plan.maxProjectComplexity === "complex" ? "Complexe" : "Très complexe"],
    ["Commandes de réalisation incluses", String(plan.projectOrdersPerPeriod)],
    ["Renouvellement automatique", "Désactivé"],
  ], [priceXof, priceGdj, initialBonus, renewalBonus, mockupsPerProject, modificationsPerProject, projectOrderLimit, plan.mockupTier, plan.maxProjectComplexity]);

  async function submit(action: "purchase" | "renew") {
    if (walletPin.length !== 6) { setError("Saisis le code portefeuille à six chiffres."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/client/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          planId,
          billingPeriod: period,
          organizationName,
          walletPin,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Le paiement de l'abonnement a échoué.");
      setMessage(String(body.message ?? "Abonnement traité."));
      setConfirmed(false);
      setRenewConfirmed(false);
      setWalletPin("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le paiement de l'abonnement a échoué.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ maxWidth: 1100, margin: "26px auto", padding: "clamp(16px,3vw,24px)", border: "1px solid #dce8f0", borderRadius: 18, background: "#fff", color: "#14263a" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "start" }}>
        <div>
          <span style={{ color: "#667d92", fontSize: 10, fontWeight: 850, letterSpacing: 1.5 }}>GESTION DE TON ABONNEMENT</span>
          <h2 style={{ margin: "7px 0", fontSize: 22 }}>Souscrire ou renouveler avec les GDJ</h2>
          <p style={{ margin: 0, color: "#62768a", fontSize: 12, lineHeight: 1.65 }}>Le choix d'une offre ne débite rien. Le débit intervient uniquement après ta confirmation explicite du montant affiché.</p>
        </div>
        {subscription && <span style={{ padding: "7px 10px", borderRadius: 30, background: subscription.status === "active" ? "#e8f7ef" : "#fff3e1", color: subscription.status === "active" ? "#277451" : "#95611d", fontSize: 10, fontWeight: 850 }}>{statusLabel}</span>}
      </div>

      {loading && <p style={{ color: "#70859a", fontSize: 12 }}>Chargement de l'abonnement…</p>}
      {!loading && !authenticated && <div style={{ marginTop: 16, padding: 14, borderRadius: 12, background: "#f1f6fa" }}>
        <p style={{ marginTop: 0, fontSize: 12 }}>Connecte-toi pour souscrire, consulter ton abonnement ou renouveler depuis ton portefeuille GDJ.</p>
        <a href="/auth" style={{ color: "#176b9b", fontWeight: 800, fontSize: 12 }}>Se connecter ou créer un compte</a>
      </div>}

      {subscription && <div style={{ marginTop: 16, padding: 14, border: "1px solid #e3ebf1", borderRadius: 12, background: "#f7fafc" }}>
        <strong style={{ fontSize: 13 }}>Offre actuelle : {planName[subscription.plan_id]}</strong>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 8, marginTop: 10 }}>
          {[
            ["Période", subscription.billing_period === "yearly" ? "Annuelle" : "Mensuelle"],
            ["Prix", money(Number(subscription.price_xof)) + " FCFA"],
            ["Équivalent", money(Number(subscription.price_gdj)) + " GDJ"],
            ["Expiration", expiry ? expiry.toLocaleDateString("fr-FR") : "Sans échéance"],
            ["Délai de grâce", subscription.grace_days + " jours"],
            ["Commandes de réalisation", subscription.project_order_quota
              ? subscription.project_order_quota.limit === 0
                ? "Aucun droit inclus"
                : `${subscription.project_order_quota.used}/${subscription.project_order_quota.limit} utilisées · ${subscription.project_order_quota.remaining} restante(s)`
              : "Indisponible"],
            ["Maquettes générées (tous projets)", subscription.mockup_quota ? `${subscription.mockup_quota.totalUsed} génération(s) réussie(s)` : "Indisponible"],
            ["Quota par projet", subscription.mockup_quota ? `${subscription.mockup_quota.perProjectLimit} maquette(s) par projet` : "Indisponible"],
            ["Modifications incluses", subscription.mockup_quota ? `${subscription.mockup_quota.modificationsPerProject} par projet` : "Indisponible"],
            ["Niveau de maquette", subscription.mockup_quota?.tier === "creator" ? "Créateur" : subscription.mockup_quota?.tier === "organization" ? "Organisation" : "Simple"],
            ["Complexité de projet autorisée", subscription.mockup_quota?.maxProjectComplexity === "standard" ? "Standard" : subscription.mockup_quota?.maxProjectComplexity === "complex" ? "Complexe" : subscription.mockup_quota?.maxProjectComplexity === "very_complex" ? "Très complexe" : "Simple"],
            ["Renouvellement automatique", subscription.auto_renew_enabled ? "Activé" : "Désactivé"],
          ].map(([label, value]) => <div key={label} style={{ padding: 9, borderRadius: 8, background: "#fff" }}><small style={{ display: "block", color: "#8394a4", fontSize: 9 }}>{label}</small><strong style={{ display: "block", marginTop: 4, fontSize: 11 }}>{value}</strong></div>)}
        </div>
        {subscription.mockup_quota?.projects?.length ? <div style={{ marginTop: 10, padding: 10, borderRadius: 9, background: "#fff" }}>
          <strong style={{ fontSize: 10, color: "#526a80" }}>Consommation des maquettes par projet</strong>
          {subscription.mockup_quota.projects.map(project => <div key={project.project_id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: "1px solid #edf1f4", fontSize: 10 }}>
            <span style={{ color: "#526a80" }}>{project.project_id}</span>
            <strong>{project.used}/{project.limit} · {project.remaining} restante(s)</strong>
          </div>)}
        </div> : null}
                {subscription.status === "grace_period" && <p style={{ color: "#97601a", fontSize: 11 }}>Ton compte est dans sa période de grâce. Renouvelle pour rétablir le statut actif.</p>}
        {subscription.status === "pending_admin_review" && <p style={{ color: "#97601a", fontSize: 11 }}>La période de grâce est terminée. Une décision administrative est requise avant toute suspension ; tes données ne sont pas supprimées automatiquement.</p>}
        {canRenew && <>
          <label style={{ display: "flex", alignItems: "start", gap: 8, marginTop: 12, color: "#526a80", fontSize: 11, lineHeight: 1.5 }}>
            <input type="checkbox" checked={renewConfirmed} onChange={event => setRenewConfirmed(event.target.checked)} style={{ marginTop: 2 }} />
            Je confirme le renouvellement et le débit de {money(Number(subscription.price_gdj))} GDJ de mon portefeuille.
          </label>
          <button type="button" onClick={() => void submit("renew")} disabled={busy || !renewConfirmed} style={{ marginTop: 8, border: 0, borderRadius: 9, padding: "11px 14px", background: renewConfirmed ? "#172b46" : "#aab6c2", color: "#fff", fontWeight: 850, fontSize: 11 }}>{busy ? "Traitement…" : "Renouveler pour " + money(Number(subscription.price_gdj)) + " GDJ"}</button>
        </>}
      </div>}

      {canPurchase && authenticated && !loading && <div style={{ marginTop: 18 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 11, fontWeight: 800, color: "#526a80" }}>Offre
            <select value={planId} onChange={event => { setPlanId(event.target.value as typeof planId); setConfirmed(false); }} style={{ border: "1px solid #dce5ec", borderRadius: 8, padding: 11, background: "#fff", color: "#172b46" }}>
              <option value="essentiel">Essentiel</option>
              <option value="createur">Créateur</option>
              <option value="organisation">Organisation</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 11, fontWeight: 800, color: "#526a80" }}>Période
            <select value={period} onChange={event => { setPeriod(event.target.value as BillingPeriod); setConfirmed(false); }} style={{ border: "1px solid #dce5ec", borderRadius: 8, padding: 11, background: "#fff", color: "#172b46" }}>
              <option value="monthly">Mensuelle</option>
              <option value="yearly">Annuelle</option>
            </select>
          </label>
        </div>
        {planId === "organisation" && <label style={{ display: "grid", gap: 6, marginTop: 12, fontSize: 11, fontWeight: 800, color: "#526a80" }}>Nom de l'organisation
          <input value={organizationName} onChange={event => setOrganizationName(event.target.value)} maxLength={160} placeholder="Ex. : Groupe / entreprise" style={{ border: "1px solid #dce5ec", borderRadius: 8, padding: 11, background: "#fff", color: "#172b46" }} />
        </label>}
        <div style={{ marginTop: 13, padding: 13, borderRadius: 10, background: "#f2f7fa" }}>
          {summary.map(([label, value]) => <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0", fontSize: 11 }}>
            <span style={{ color: "#6d8296" }}>{label}</span><strong style={{ textAlign: "right", color: "#1a3550" }}>{value}</strong>
          </div>)}
        </div>
        <label style={{ display: "flex", alignItems: "start", gap: 9, marginTop: 13, color: "#526a80", fontSize: 11, lineHeight: 1.55 }}>
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} style={{ marginTop: 2 }} />
          Je confirme l'achat de cette offre et j'autorise le débit immédiat de {money(priceGdj)} GDJ de mon portefeuille. Le bonus indiqué sera crédité séparément après le paiement.
        </label>
        <button type="button" onClick={() => void submit("purchase")} disabled={busy || !confirmed || (planId === "organisation" && organizationName.trim().length < 2)} style={{ marginTop: 12, width: "100%", border: 0, borderRadius: 9, padding: 13, background: confirmed ? "#7554b7" : "#aab6c2", color: "#fff", fontWeight: 900, fontSize: 12, cursor: confirmed ? "pointer" : "not-allowed" }}>
          {busy ? "Paiement en cours…" : "Confirmer et payer " + money(priceGdj) + " GDJ"}
        </button>
      </div>}

      <p style={{ margin: "14px 0 0", color: "#8191a1", fontSize: 10, lineHeight: 1.6 }}>Aucun renouvellement automatique. Les bonus de fidélité de 50 % s'appliquent aux renouvellements mensuels payés ; aucun bonus annuel n'est activé. Après expiration, une période de grâce est appliquée, puis le dossier passe en revue administrative sans suppression automatique des données.</p>
      <label style={{ display: "grid", gap: 6, marginTop: 14, maxWidth: 340, color: "#526a80", fontSize: 11, fontWeight: 800 }}>Code confidentiel du portefeuille (6 chiffres)
        <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={walletPin} onChange={event => setWalletPin(event.target.value.replace(/\D/g, "").slice(0, 6))} style={{ border: "1px solid #dce5ec", borderRadius: 8, padding: 11, background: "#fff", color: "#172b46", letterSpacing: 5 }} />
      </label>
      <p style={{ margin: "5px 0", color: "#718196", fontSize: 10 }}>Code à configurer dans <a href="/account/wallet/pin" style={{ color: "#176b9b", fontWeight: 800 }}>les paramètres du portefeuille</a>.</p>
      {error && <p role="alert" style={{ color: "#a43e35", fontSize: 11 }}>{error}</p>}
      {message && <p role="status" style={{ color: "#23724d", fontSize: 11 }}>{message}</p>}
    </section>
  );
}
