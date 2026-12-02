import { NextResponse, type NextRequest } from "next/server";
import { evaluateQuoteWithRegistry, type ManagedTariffRule } from "@/lib/merkora-core/tariff-registry";
import { buildClientQuoteDraftRecords } from "@/lib/merkora-core/quote-persistence";
import type { QuoteCommercialMode, QuoteComplexity, QuoteScopeItem } from "@/lib/merkora-core/quote-engine";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const journeys = ["catalogue", "idp", "drt"] as const;
const commercialModes: QuoteCommercialMode[] = ["packaged_product", "custom_modular", "standalone_service", "external_costs"];
const complexities: QuoteComplexity[] = ["simple", "standard", "complex", "very_complex"];
const roles = ["package", "module", "stage", "standalone_service", "external_cost"] as const;
const treatments = ["included", "billable", "manual_review"] as const;

function parseItems(value: unknown): QuoteScopeItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return null;
  const items: QuoteScopeItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== "string" || !item.id.trim() ||
        typeof item.label !== "string" || !item.label.trim() ||
        typeof item.domainId !== "string" || !item.domainId.trim() ||
        typeof item.capabilityId !== "string" || !item.capabilityId.trim() ||
        !treatments.includes(item.billingTreatment as typeof treatments[number]) ||
        !roles.includes(item.commercialRole as typeof roles[number])) return null;
    if (item.moduleId !== undefined && typeof item.moduleId !== "string") return null;
    if (item.billingKey !== undefined && typeof item.billingKey !== "string") return null;
    if (item.tariffRuleId !== undefined && typeof item.tariffRuleId !== "string") return null;
    if (item.quantity !== undefined && (!Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1)) return null;
    if (item.complexity !== undefined && !complexities.includes(item.complexity as QuoteComplexity)) return null;
    items.push({
      id: item.id.trim(),
      label: item.label.trim(),
      domainId: item.domainId.trim(),
      capabilityId: item.capabilityId.trim(),
      moduleId: typeof item.moduleId === "string" ? item.moduleId.trim() : undefined,
      billingKey: typeof item.billingKey === "string" ? item.billingKey.trim() : undefined,
      tariffRuleId: typeof item.tariffRuleId === "string" ? item.tariffRuleId.trim() : undefined,
      billingTreatment: item.billingTreatment as QuoteScopeItem["billingTreatment"],
      commercialRole: item.commercialRole as QuoteScopeItem["commercialRole"],
      quantity: typeof item.quantity === "number" ? item.quantity : 1,
      complexity: (item.complexity as QuoteComplexity | undefined) ?? "standard",
    });
  }
  return items;
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { originHost = ""; }
  if (!originHost || !host || originHost !== host) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion à la base indisponible." }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données de devis invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Données de devis invalides." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const requestId = input.requestId;
  const journey = input.journey;
  const commercialMode = input.commercialMode;
  const items = parseItems(input.items);
  if (!uuid(requestId) || !journeys.includes(journey as typeof journeys[number]) ||
      !commercialModes.includes(commercialMode as QuoteCommercialMode) || !items) {
    return NextResponse.json({ error: "Demande, parcours, mode commercial ou lignes tarifaires invalides." }, { status: 400 });
  }

  const { data: clientRequest, error: requestError } = await supabase.from("client_requests")
    .select("id,user_id,project_id,project_title,payload")
    .eq("id", requestId)
    .maybeSingle();
  if (requestError || !clientRequest) {
    return NextResponse.json({ error: "Demande client introuvable ou inaccessible." }, { status: 404 });
  }

  const [tariffResult, groupResult] = await Promise.all([
    supabase.from("pctd_tariff_rules").select("*").eq("status", "active"),
    supabase.from("client_quotes").select("id").eq("request_id", requestId).maybeSingle(),
  ]);
  if (tariffResult.error || groupResult.error) {
    return NextResponse.json({ error: "Impossible de lire le catalogue tarifaire ou le groupe de devis." }, { status: 502 });
  }

  const managedRules: ManagedTariffRule[] = (tariffResult.data ?? []).map(rule => ({
    id: rule.id,
    name: rule.label,
    description: rule.description ?? undefined,
    capabilityId: rule.capability_id,
    domainIds: rule.domain_ids ?? undefined,
    moduleIds: rule.module_ids ?? undefined,
    unitPriceXof: Number(rule.unit_price_xof),
    complexityMultipliers: rule.complexity_multipliers ?? {},
    billingMode: rule.billing_mode,
    unitLabel: rule.unit_label,
    status: rule.status,
    validFrom: rule.valid_from ?? undefined,
    validUntil: rule.valid_until ?? undefined,
    version: Number(rule.version),
    updatedAt: rule.updated_at,
  }));

  const isEvolutionRequest = Boolean(
    clientRequest.payload && typeof clientRequest.payload === "object" &&
    !Array.isArray(clientRequest.payload) &&
    (clientRequest.payload as Record<string, unknown>).isEvolutionRequest === true
  );
  const effectiveCommercialMode: QuoteCommercialMode = isEvolutionRequest
    ? "standalone_service"
    : commercialMode as QuoteCommercialMode;
  if (isEvolutionRequest && items.some(item => item.commercialRole !== "standalone_service")) {
    return NextResponse.json({ error: "Une demande d’évolution doit rester un devis de service complémentaire." }, { status: 422 });
  }

  const quoteGroupId = groupResult.data?.id ?? crypto.randomUUID();
  const { data: latestVersions, error: versionsError } = await supabase.from("client_quote_versions")
    .select("version_number")
    .eq("quote_id", quoteGroupId)
    .order("version_number", { ascending: false })
    .limit(1);
  if (versionsError) return NextResponse.json({ error: "Impossible de lire l'historique du devis." }, { status: 502 });

  const versionNumber = Number(latestVersions?.[0]?.version_number ?? 0) + 1;
  const onDate = new Date().toISOString().slice(0, 10);
  const tariffVersion = managedRules.map(rule => `${rule.id}@${rule.version}`).sort().join("|") || `no-active-rules-${onDate}`;
  const evaluation = evaluateQuoteWithRegistry({
    quoteId: quoteGroupId,
    journey: journey as (typeof journeys)[number],
    commercialMode: effectiveCommercialMode,
    tariffVersion,
    items,
    tariffRules: managedRules,
    onDate,
    createdAt: new Date().toISOString(),
  });
  if (evaluation.quote.externalCostsXof > 0) {
    return NextResponse.json({
      error: "Les coûts réels des fournisseurs (API, IA, SMS, WhatsApp, e-mail, hébergement fournisseur) restent à la charge interne de MerKora. Ajoute au devis uniquement des prestations du catalogue tarifaire client.",
    }, { status: 422 });
  }

  let quoteForPersistence = evaluation.quote;
  const { data: subscription } = await supabase.from("client_subscriptions")
    .select("id,plan_id,status,period_started_at,expires_at")
    .eq("user_id", clientRequest.user_id)
    .maybeSingle();
  if (!isEvolutionRequest && subscription && subscription.status === "active" &&
      (subscription.plan_id === "decouverte" || (subscription.expires_at && new Date(subscription.expires_at).getTime() > Date.now()))) {
    const { data: planRule } = await supabase.from("pctd_subscription_plan_rules")
      .select("project_order_quota,is_active")
      .eq("plan_id", subscription.plan_id)
      .maybeSingle();
    const projectOrderLimit = planRule?.is_active ? Number(planRule.project_order_quota) : 0;
    const { count: projectOrdersUsed } = await supabase.from("client_project_order_entitlements")
      .select("id", { count: "exact", head: true })
      .eq("subscription_id", subscription.id)
      .eq("period_started_at", subscription.period_started_at);
    const used = projectOrdersUsed ?? 0;
    const { data: existingOrder } = await supabase.from("client_project_order_entitlements")
      .select("id")
      .eq("request_id", clientRequest.id)
      .maybeSingle();
    const hasProjectRight = projectOrderLimit > used && !existingOrder;
    if (hasProjectRight) {
      const coveredLines = evaluation.quote.lines.map(line => {
        if (!["package", "module", "stage"].includes(line.commercialRole) || line.status !== "priced") return line;
        return {
          ...line,
          amountXof: 0,
          amountGdj: 0,
          status: "included" as const,
          reason: "Pris en charge par le droit de réalisation de l’abonnement " + subscription.plan_id + ".",
        };
      });
      const coveredLineCount = coveredLines.filter(line => line.reason?.startsWith("Pris en charge par le droit de réalisation")).length;
      const totalXof = coveredLines.filter(line => line.commercialRole !== "external_cost").reduce((sum, line) => sum + line.amountXof, 0);
      const externalCostsXof = coveredLines.filter(line => line.commercialRole === "external_cost").reduce((sum, line) => sum + line.amountXof, 0);
      const customerTotalXof = totalXof + externalCostsXof;
      quoteForPersistence = {
        ...evaluation.quote,
        lines: coveredLines,
        totalXof,
        totalGdj: totalXof * 4,
        externalCostsXof,
        customerTotalXof,
        customerTotalGdj: customerTotalXof * 4,
        subscriptionCoverage: {
          planId: subscription.plan_id,
          projectOrderLimit,
          projectOrdersUsed: used,
          projectCreationCreditXof: evaluation.quote.totalXof - totalXof,
          coveredLineCount,
        },
      };
    }
  }

  const records = buildClientQuoteDraftRecords({
    quote: quoteForPersistence,
    requestId: clientRequest.id,
    clientUserId: clientRequest.user_id,
    adminUserId: admin.id,
    quoteGroupId,
    quoteVersionId: crypto.randomUUID(),
    versionNumber,
    evaluationId: crypto.randomUUID(),
  });

  const { data, error } = await supabase.rpc("pctd_save_quote_draft", {
    p_quote_group: records.quoteGroup,
    p_quote_version: records.quoteVersion,
    p_evaluation: records.evaluation,
  });
  if (error) {
    const schemaMissing = ["42883", "42P01", "PGRST202", "PGRST205"].includes(error.code ?? "");
    return NextResponse.json({
      error: schemaMissing ? "La persistance PCTD attend sa migration." : error.message,
    }, { status: schemaMissing ? 503 : 409 });
  }

  return NextResponse.json({
    ...((data && typeof data === "object") ? data as Record<string, unknown> : {}),
    quote: quoteForPersistence,
    resolutions: evaluation.resolutions,
    projectTitle: clientRequest.project_title,
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
