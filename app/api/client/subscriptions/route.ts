import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { SUBSCRIPTION_PLANS, type SubscriptionPlanId } from "@/lib/subscriptions/entitlements";

export const dynamic = "force-dynamic";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service d’abonnement indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  const { data: state, error: stateError } = await supabase.rpc("gdj_refresh_subscription_state");
  if (stateError) return NextResponse.json({ error: "Impossible d’actualiser l’état de l’abonnement." }, { status: 503 });
  const { data: subscriptionRecord, error } = await supabase.from("client_subscriptions")
    .select("id,user_id,organization_id,plan_id,billing_period,status,price_xof,price_gdj,initial_bonus_gdj,renewal_base_gdj,renewal_loyalty_gdj,active_projects_limit,users_limit,prototypes_per_project,workspaces_limit,invited_active_limit,grace_days,auto_renew_enabled,started_at,period_started_at,expires_at,grace_until,initial_bonus_awarded_at,last_renewal_bonus_awarded_at")
    .eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Impossible de lire l’abonnement du compte." }, { status: 503 });

  type SubscriptionWithOrderQuota = NonNullable<typeof subscriptionRecord> & {
    project_order_quota: {
      limit: number;
      used: number;
      remaining: number;
      period_started_at: string;
    };
    mockup_quota: { limit: number; used: number; remaining: number; perProjectLimit: number; totalUsed: number; projects: Array<{ project_id: string; used: number; remaining: number; limit: number }>; tier: string; maxProjectComplexity: string; modificationsPerProject: number; period_started_at: string };
  };
  let subscription: SubscriptionWithOrderQuota | null = subscriptionRecord
    ? { ...subscriptionRecord, project_order_quota: { limit: 0, used: 0, remaining: 0, period_started_at: subscriptionRecord.period_started_at }, mockup_quota: { limit: 0, used: 0, remaining: 0, perProjectLimit: 0, totalUsed: 0, projects: [], tier: "simple", maxProjectComplexity: "simple", modificationsPerProject: 0, period_started_at: subscriptionRecord.period_started_at } }
    : null;
  if (subscriptionRecord) {
    const planId = subscriptionRecord.plan_id as SubscriptionPlanId;
    const periodStartedAt = subscriptionRecord.period_started_at ?? new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
    const { count, error: usageError } = await supabase.from("client_project_order_entitlements")
      .select("id", { count: "exact", head: true })
      .eq("subscription_id", subscriptionRecord.id)
      .eq("period_started_at", periodStartedAt);
    if (usageError) {
      return NextResponse.json({ error: "Impossible de lire les droits de réalisation de cette période." }, { status: 503 });
    }
    const used = count ?? 0;
    const { data: planRule, error: planRuleError } = await supabase.from("pctd_subscription_plan_rules")
      .select("project_order_quota,mockups_per_project,modifications_per_project,is_active")
      .eq("plan_id", planId).maybeSingle();
    if (planRuleError) return NextResponse.json({ error: "Impossible de lire les règles de cette formule." }, { status: 503 });
    const { data: mockupRows, error: mockupUsageError } = await supabase.from("client_mockup_generation_usage")
      .select("project_id,status")
      .eq("subscription_id", subscriptionRecord.id)
      .eq("period_started_at", periodStartedAt)
      .in("status", ["reserved", "completed"]);
    if (mockupUsageError) return NextResponse.json({ error: "Impossible de lire les droits de maquette par projet." }, { status: 503 });
    const effectiveOrderLimit = planRule ? (planRule.is_active ? Number(planRule.project_order_quota) : 0) : (SUBSCRIPTION_PLANS[planId]?.projectOrdersPerPeriod ?? 0);
    const mockupLimit = planRule ? (planRule.is_active ? Number(planRule.mockups_per_project) : 0) : (SUBSCRIPTION_PLANS[planId]?.mockupsPerProject ?? 0);
    const projectsUsage = new Map<string, number>();
    for (const row of mockupRows ?? []) projectsUsage.set(row.project_id, (projectsUsage.get(row.project_id) ?? 0) + 1);
    const projects = [...projectsUsage.entries()].map(([project_id, projectUsed]) => ({
      project_id, used: projectUsed, limit: mockupLimit, remaining: Math.max(0, mockupLimit - projectUsed),
    }));
    const totalUsed = [...projectsUsage.values()].reduce((sum, value) => sum + value, 0);
    subscription = {
      ...subscriptionRecord,
      project_order_quota: {
        limit: effectiveOrderLimit,
        used,
        remaining: Math.max(0, effectiveOrderLimit - used),
        period_started_at: periodStartedAt,
      },
      mockup_quota: {
        limit: mockupLimit,
        used: totalUsed,
        remaining: 0,
        perProjectLimit: mockupLimit,
        totalUsed,
        projects,
        tier: SUBSCRIPTION_PLANS[planId]?.mockupTier ?? "simple",
        maxProjectComplexity: SUBSCRIPTION_PLANS[planId]?.maxProjectComplexity ?? "simple",
        modificationsPerProject: planRule?.is_active ? Number(planRule.modifications_per_project) : (SUBSCRIPTION_PLANS[planId]?.includedModificationsPerProject ?? 0),
        period_started_at: periodStartedAt,
      },
    };
  }
  const { data: planRules, error: planRulesError } = await supabase.from("pctd_subscription_plan_rules")
    .select("plan_id,project_order_quota,mockups_per_project,modifications_per_project,is_active")
    .eq("is_active", true);
  if (planRulesError) return NextResponse.json({ error: "Impossible de lire les avantages des formules." }, { status: 503 });
  return NextResponse.json({ subscription, state, plan_rules: planRules ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service d’abonnement indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  const values = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const action = String(values.action ?? "");
  const walletPin = values.walletPin;
  if ((action === "purchase" || action === "renew") && (typeof walletPin !== "string" || !/^[0-9]{6}$/.test(walletPin))) {
    return NextResponse.json({ error: "Le code confidentiel du portefeuille doit contenir six chiffres." }, { status: 400 });
  }
  let data: unknown;
  let error: { message: string } | null = null;

  if (action === "purchase") {
    const planId = String(values.planId ?? "").toLowerCase();
    const billingPeriod = String(values.billingPeriod ?? "monthly").toLowerCase();
    const organizationName = String(values.organizationName ?? "").trim();
    if (!["essentiel", "createur", "organisation"].includes(planId) || !["monthly", "yearly"].includes(billingPeriod)) {
      return NextResponse.json({ error: "Offre ou période invalide." }, { status: 400 });
    }
    if (planId === "organisation" && organizationName.length < 2) {
      return NextResponse.json({ error: "Indique le nom de ton organisation." }, { status: 400 });
    }
    const result = await supabase.rpc("gdj_purchase_subscription", {
      p_plan_id: planId,
      p_billing_period: billingPeriod,
      p_operation_id: randomUUID(),
      p_pin: walletPin,
      p_organization_name: planId === "organisation" ? organizationName : null,
    });
    data = result.data;
    error = result.error;
  } else if (action === "renew") {
    const result = await supabase.rpc("gdj_renew_subscription", { p_operation_id: randomUUID(), p_pin: walletPin });
    data = result.data;
    error = result.error;
  } else {
    return NextResponse.json({ error: "Action d’abonnement inconnue." }, { status: 400 });
  }

  if (!error && data && typeof data === "object" && (data as Record<string, unknown>).status === "pin_invalid") {
    return NextResponse.json({ error: "Code portefeuille incorrect ou temporairement verrouillé." }, { status: 403 });
  }
  if (error) {
    const message = error.message ?? "Le traitement de l’abonnement a échoué.";
    const status = /solde|insuffisant|portefeuille/i.test(message) ? 402 : 409;
    return NextResponse.json({ error: message }, { status });
  }
  return NextResponse.json({
    result: data,
    message: action === "renew"
      ? "Renouvellement payé depuis le portefeuille GDJ. Le bonus mensuel éventuel a été crédité séparément."
      : "Abonnement activé après confirmation du débit GDJ. Le bonus initial a été crédité séparément.",
  }, { headers: { "Cache-Control": "no-store" } });
}
