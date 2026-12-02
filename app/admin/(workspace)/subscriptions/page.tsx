import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import { updateSubscriptionPlanRules, updateSubscriptionStatus } from "./actions";

export const dynamic = "force-dynamic";
const money = (amount: number) => new Intl.NumberFormat("fr-FR").format(amount);
const names: Record<string, string> = { decouverte: "Découverte", essentiel: "Essentiel", createur: "Créateur", organisation: "Organisation" };
type PlanRuleRow = { plan_id: string; project_order_quota: number; mockups_per_project: number; modifications_per_project: number; is_active: boolean; updated_at: string };

export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; rulesUpdated?: string; error?: string }>;
}) {
  await requireMerkoraAdmin();
  const params = await searchParams;
  const supabase = await getSupabaseServerClient();
  let subscriptions: Array<Record<string, any>> = [];
  let events: Array<Record<string, any>> = [];
  let planRules: PlanRuleRow[] = [];
  let error = "";
  if (!supabase) error = "Connexion à Supabase indisponible.";
  else {
    const [subResult, eventResult, planRuleResult] = await Promise.all([
      supabase.from("client_subscriptions")
        .select("id,user_id,organization_id,plan_id,billing_period,status,price_xof,price_gdj,grace_days,auto_renew_enabled,started_at,expires_at,grace_until")
        .order("created_at", { ascending: false }).limit(500),
      supabase.from("client_subscription_events")
        .select("subscription_id,user_id,event_type,amount_xof,amount_gdj,bonus_gdj,created_at")
        .order("created_at", { ascending: false }).limit(80),
      supabase.from("pctd_subscription_plan_rules")
        .select("plan_id,project_order_quota,mockups_per_project,modifications_per_project,is_active,updated_at")
        .order("plan_id", { ascending: true }),
    ]);
    if (subResult.error) error = subResult.error.message;
    else subscriptions = subResult.data ?? [];
    if (!eventResult.error) events = eventResult.data ?? [];
    if (!planRuleResult.error) planRules = (planRuleResult.data ?? []) as PlanRuleRow[];
    else error = error || planRuleResult.error.message;
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f3f8fb", color: "#173b53", padding: "24px clamp(14px,3vw,36px)", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <AdminWorkspaceNav active="/admin/subscriptions" />
        <header style={{ margin: "22px 0", padding: "26px clamp(18px,3vw,32px)", border: "1px solid #c8e8f8", borderRadius: 18, background: "linear-gradient(115deg,#e4f5ff,#effbf4)" }}>
          <span style={{ color: "#2588b5", fontSize: 10, fontWeight: 850, letterSpacing: 1.5 }}>ADMINISTRATION · ABONNEMENTS & CONTINUITÉ</span>
          <h1 style={{ margin: "9px 0", fontSize: "clamp(25px,4vw,36px)" }}>Suivi des abonnements</h1>
          <p style={{ maxWidth: 820, margin: 0, color: "#5f7d91", fontSize: 13, lineHeight: 1.75 }}>Suivi des offres, périodes, crédits GDJ, renouvellements et dossiers arrivés en revue administrative. Aucun abonnement n'est suspendu automatiquement ; toute suspension exige une décision et un motif administratif.</p>
        </header>

        {params.updated === "1" && <p role="status" style={{ padding: 12, borderRadius: 9, background: "#e7f7ee", color: "#26734d", fontSize: 12 }}>Décision administrative enregistrée.</p>}
        {params.rulesUpdated === "1" && <p role="status" style={{ padding: 12, borderRadius: 9, background: "#e7f7ee", color: "#26734d", fontSize: 12 }}>Les quotas de la formule ont été mis à jour.</p>}
        {params.error && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ed", color: "#9c3d33", fontSize: 12 }}>La modification n'a pas pu être enregistrée. Vérifie le statut, le motif et la période payée.</p>}
        {error && <p role="alert" style={{ color: "#9c3d33", fontSize: 12 }}>Lecture impossible : {error}</p>}

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
          {[
            ["Tous les abonnements", String(subscriptions.length)],
            ["Actifs", String(subscriptions.filter(s => s.status === "active").length)],
            ["Période de grâce", String(subscriptions.filter(s => s.status === "grace_period").length)],
            ["À examiner", String(subscriptions.filter(s => s.status === "pending_admin_review").length)],
            ["Suspendus", String(subscriptions.filter(s => s.status === "suspended").length)],
          ].map(([label, value]) => <article key={label} style={{ padding: 15, border: "1px solid #dceaf1", borderRadius: 12, background: "#fff" }}><small style={{ color: "#7b91a0", fontSize: 10 }}>{label}</small><strong style={{ display: "block", marginTop: 6, fontSize: 24 }}>{value}</strong></article>)}
        </section>

        <section style={{ marginTop: 16, padding: 20, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
          <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Règles des formules et quotas</h2>
          <p style={{ margin: "0 0 14px", color: "#708795", fontSize: 11, lineHeight: 1.6 }}>Ces paramètres sont appliqués côté serveur : droits de commande par période, générations de maquettes par projet et modifications incluses par projet. Les générations réussies restent consommées même si le client abandonne le projet.</p>
          <div style={{ display: "grid", gap: 10 }}>
            {planRules.map(rule => <form key={rule.plan_id} action={updateSubscriptionPlanRules} style={{ display: "grid", gridTemplateColumns: "minmax(100px,1fr) repeat(3,minmax(100px,130px)) minmax(90px,110px) auto", gap: 8, alignItems: "end", padding: 12, border: "1px solid #e5edf2", borderRadius: 10, background: "#fbfdff" }}>
              <input type="hidden" name="planId" value={rule.plan_id} />
              <strong style={{ fontSize: 12 }}>{names[rule.plan_id] ?? rule.plan_id}</strong>
              <label style={{ display: "grid", gap: 4, fontSize: 9, color: "#708795" }}>Projets commandables<input name="projectOrders" type="number" min="0" max="100" required defaultValue={rule.project_order_quota} style={{ width: "100%", boxSizing: "border-box", padding: 8, border: "1px solid #d7e3eb", borderRadius: 7 }} /></label>
              <label style={{ display: "grid", gap: 4, fontSize: 9, color: "#708795" }}>Maquettes / projet<input name="mockupsPerProject" type="number" min="0" max="100" required defaultValue={rule.mockups_per_project} style={{ width: "100%", boxSizing: "border-box", padding: 8, border: "1px solid #d7e3eb", borderRadius: 7 }} /></label>
              <label style={{ display: "grid", gap: 4, fontSize: 9, color: "#708795" }}>Modifications / projet<input name="modificationsPerProject" type="number" min="0" max="100" required defaultValue={rule.modifications_per_project} style={{ width: "100%", boxSizing: "border-box", padding: 8, border: "1px solid #d7e3eb", borderRadius: 7 }} /></label>
              <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 9, color: "#708795" }}><input type="checkbox" name="isActive" defaultChecked={rule.is_active} /> Active</label>
              <button type="submit" style={{ border: 0, borderRadius: 8, padding: "9px 11px", background: "#173b53", color: "#fff", fontSize: 10, fontWeight: 850 }}>Enregistrer</button>
            </form>)}
          </div>
          {planRules.length === 0 && <p style={{ color: "#9c3d33", fontSize: 11 }}>Le référentiel des formules n'est pas disponible. Vérifie la migration PCTD des quotas.</p>}
        </section>

        <section style={{ marginTop: 16, padding: 20, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Registre des abonnements</h2>
          {subscriptions.length === 0 && !error && <p style={{ color: "#708795", fontSize: 12 }}>Aucun abonnement enregistré pour le moment.</p>}
          <div style={{ display: "grid", gap: 11 }}>
            {subscriptions.map(sub => {
              const subEvents = events.filter(event => event.subscription_id === sub.id).slice(0, 3);
              const expiry = sub.expires_at ? new Date(String(sub.expires_at)) : null;
              return <article key={String(sub.id)} style={{ padding: 15, border: "1px solid #e5edf2", borderRadius: 11, background: "#fbfdff" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{names[String(sub.plan_id)] ?? String(sub.plan_id)}</strong>
                    <p style={{ margin: "5px 0 0", color: "#708795", fontSize: 10 }}>Compte {String(sub.user_id).slice(0, 8)}… · {sub.billing_period === "yearly" ? "Annuel" : "Mensuel"}{sub.organization_id ? " · Organisation associée" : ""}</p>
                  </div>
                  <span style={{ padding: "6px 9px", borderRadius: 30, background: sub.status === "active" ? "#e5f7ed" : "#fff4e5", color: sub.status === "active" ? "#267d58" : "#93611d", fontSize: 9, fontWeight: 850 }}>{String(sub.status).toUpperCase()}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8, marginTop: 12 }}>
                  {[
                    ["Prix", money(Number(sub.price_xof)) + " FCFA"],
                    ["Débit GDJ", money(Number(sub.price_gdj)) + " GDJ"],
                    ["Expiration", expiry ? expiry.toLocaleDateString("fr-FR") : "Sans échéance"],
                    ["Grâce", String(sub.grace_days) + " jours"],
                    ["Renouvellement auto", sub.auto_renew_enabled ? "Activé" : "Désactivé"],
                  ].map(([label, value]) => <div key={label} style={{ padding: 9, borderRadius: 8, background: "#f0f7fb" }}><small style={{ display: "block", color: "#8196a4", fontSize: 9 }}>{label}</small><strong style={{ display: "block", marginTop: 4, fontSize: 11 }}>{value}</strong></div>)}
                </div>
                {subEvents.length > 0 && <div style={{ marginTop: 10, paddingTop: 9, borderTop: "1px solid #e5edf2" }}>{subEvents.map((event, i) => <p key={String(event.event_type) + i} style={{ margin: "4px 0", color: "#617b8d", fontSize: 10 }}>{String(event.event_type)} · {new Date(String(event.created_at)).toLocaleDateString("fr-FR")} · {money(Number(event.amount_gdj))} GDJ{Number(event.bonus_gdj) ? " + " + money(Number(event.bonus_gdj)) + " GDJ bonus" : ""}</p>)}</div>}
                {sub.status !== "cancelled" && <form action={updateSubscriptionStatus} style={{ display: "grid", gridTemplateColumns: "minmax(130px,180px) minmax(180px,1fr) auto", gap: 8, marginTop: 12 }}>
                  <input type="hidden" name="subscriptionId" value={String(sub.id)} />
                  <select name="status" defaultValue={sub.status === "suspended" ? "active" : "suspended"} style={{ minWidth: 0, border: "1px solid #d7e3eb", borderRadius: 8, padding: 9, background: "#fff", color: "#173b53", fontSize: 10 }}>
                    <option value="pending_admin_review">Renvoyer en revue administrative</option>
                    <option value="suspended">Suspendre</option>
                    <option value="active">Réactiver si la période est payée</option>
                    <option value="cancelled">Résilier</option>
                  </select>
                  <input name="reason" required minLength={8} maxLength={500} placeholder="Motif obligatoire de la décision administrative" style={{ minWidth: 0, border: "1px solid #d7e3eb", borderRadius: 8, padding: 9, fontSize: 10 }} />
                  <button type="submit" style={{ border: 0, borderRadius: 8, padding: "9px 12px", background: "#173b53", color: "#fff", fontSize: 10, fontWeight: 850 }}>Enregistrer</button>
                </form>}
              </article>;
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
