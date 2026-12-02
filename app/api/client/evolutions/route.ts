import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type ProjectRow = { id: string; project_id: string; project_title: string; created_at: string };
type EvolutionTariff = { id: string; rule_key: string; label: string; description: string | null; capability_id: string; billing_mode: string; unit_price_xof: number; unit_label: string };

async function authenticated() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { response: NextResponse.json({ error: "Service client indisponible." }, { status: 503 }) };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Connecte-toi pour gérer les évolutions de tes projets." }, { status: 401 }) };
  return { supabase, user };
}

async function orderedProjects(supabase: NonNullable<Awaited<ReturnType<typeof getSupabaseServerClient>>>, userId: string) {
  const { data: requests, error } = await supabase.from("client_requests")
    .select("id,project_id,project_title,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error || !requests?.length) return { projects: [] as ProjectRow[], error: error?.message ?? null };

  const ids = requests.map(row => row.id);
  const [entitlementsResult, quotesResult] = await Promise.all([
    supabase.from("client_project_order_entitlements").select("request_id").eq("user_id", userId).in("request_id", ids),
    supabase.from("client_quotes").select("id,request_id").eq("client_user_id", userId).in("request_id", ids),
  ]);
  if (entitlementsResult.error || quotesResult.error) {
    return { projects: [] as ProjectRow[], error: entitlementsResult.error?.message ?? quotesResult.error?.message ?? "Lecture des commandes impossible." };
  }

  const quoteGroups = quotesResult.data ?? [];
  const quoteIds = quoteGroups.map(row => row.id);
  const { data: versions, error: versionsError } = quoteIds.length
    ? await supabase.from("client_quote_versions").select("id,quote_id").eq("client_user_id", userId).in("quote_id", quoteIds)
    : { data: [], error: null };
  if (versionsError) return { projects: [] as ProjectRow[], error: versionsError.message };
  const versionIds = (versions ?? []).map(row => row.id);
  const { data: invoices, error: invoiceError } = versionIds.length
    ? await supabase.from("client_invoices").select("quote_version_id,payment_status").eq("client_user_id", userId).in("quote_version_id", versionIds)
    : { data: [], error: null };
  if (invoiceError) return { projects: [] as ProjectRow[], error: invoiceError.message };

  const ordered = new Set((entitlementsResult.data ?? []).map(row => row.request_id));
  const paidVersions = new Set((invoices ?? []).filter(row => row.payment_status === "paid").map(row => row.quote_version_id));
  const quoteById = new Map((versions ?? []).map(row => [row.id, row.quote_id]));
  const requestByQuote = new Map(quoteGroups.map(row => [row.id, row.request_id]));
  for (const versionId of paidVersions) {
    const quoteId = quoteById.get(versionId);
    const requestId = quoteId ? requestByQuote.get(quoteId) : undefined;
    if (requestId) ordered.add(requestId);
  }
  return {
    projects: (requests as ProjectRow[]).filter(row => ordered.has(row.id)),
    error: null,
  };
}

export async function GET() {
  const auth = await authenticated();
  if ("response" in auth) return auth.response;
  const [projectResult, tariffResult] = await Promise.all([
    orderedProjects(auth.supabase, auth.user.id),
    auth.supabase.from("pctd_tariff_rules")
      .select("id,rule_key,label,description,capability_id,billing_mode,unit_price_xof,unit_label")
      .eq("status", "active")
      .like("rule_key", "EVOL-%")
      .order("label", { ascending: true }),
  ]);
  if (projectResult.error || tariffResult.error) {
    return NextResponse.json({ error: projectResult.error ?? tariffResult.error?.message ?? "Catalogue indisponible." }, { status: 503 });
  }
  const tariffs: EvolutionTariff[] = (tariffResult.data ?? []).map(row => ({
    ...row,
    unit_price_xof: Number(row.unit_price_xof),
  }));
  return NextResponse.json({ projects: projectResult.projects, tariffs }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { originHost = ""; }
  if (!originHost || !host || originHost !== host) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }
  const auth = await authenticated();
  if ("response" in auth) return auth.response;

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Données d’évolution invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Données d’évolution invalides." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const parentRequestId = typeof input.parentRequestId === "string" ? input.parentRequestId : "";
  const selections = Array.isArray(input.selections) ? input.selections : [];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parentRequestId) ||
      selections.length < 1 || selections.length > 30) {
    return NextResponse.json({ error: "Sélectionne un projet commandé et au moins une évolution." }, { status: 400 });
  }

  const { projects, error: projectError } = await orderedProjects(auth.supabase, auth.user.id);
  if (projectError) return NextResponse.json({ error: "Impossible de vérifier la commande du projet." }, { status: 503 });
  const parent = projects.find(row => row.id === parentRequestId);
  if (!parent) return NextResponse.json({ error: "Les évolutions sont disponibles uniquement pour un projet déjà commandé." }, { status: 403 });

  const parsedSelections: Array<{ tariffRuleId: string; quantity: number }> = [];
  for (const value of selections) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return NextResponse.json({ error: "Une ligne d’évolution est invalide." }, { status: 400 });
    }
    const row = value as Record<string, unknown>;
    if (typeof row.tariffRuleId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.tariffRuleId) ||
        !Number.isSafeInteger(row.quantity) || Number(row.quantity) < 1 || Number(row.quantity) > 100) {
      return NextResponse.json({ error: "Une quantité ou un tarif sélectionné est invalide." }, { status: 400 });
    }
    parsedSelections.push({ tariffRuleId: row.tariffRuleId, quantity: Number(row.quantity) });
  }
  if (new Set(parsedSelections.map(row => row.tariffRuleId)).size !== parsedSelections.length) {
    return NextResponse.json({ error: "Une évolution ne peut apparaître qu’une seule fois dans la sélection." }, { status: 400 });
  }

  const tariffIds = parsedSelections.map(row => row.tariffRuleId);
  const { data: tariffRows, error: tariffError } = await auth.supabase.from("pctd_tariff_rules")
    .select("id,rule_key,label,capability_id,domain_ids,billing_mode,unit_price_xof,unit_label")
    .eq("status", "active")
    .like("rule_key", "EVOL-%")
    .in("id", tariffIds);
  if (tariffError || (tariffRows ?? []).length !== tariffIds.length) {
    return NextResponse.json({ error: "Un tarif d’évolution n’est plus disponible. Actualise le catalogue." }, { status: 409 });
  }

  const tariffById = new Map((tariffRows ?? []).map(row => [row.id, row]));
  const scopeItems = parsedSelections.map((selection, index) => {
    const tariff = tariffById.get(selection.tariffRuleId)!;
    return {
      id: tariff.rule_key + "-" + String(index + 1),
      label: tariff.label,
      domainId: tariff.domain_ids?.[0] ?? "general",
      capabilityId: tariff.capability_id,
      billingKey: tariff.capability_id,
      billingTreatment: "billable",
      commercialRole: "standalone_service",
      tariffRuleId: tariff.id,
      quantity: selection.quantity,
      complexity: "standard",
      unitLabel: tariff.unit_label,
    };
  });

  const adminSupabase = getSupabaseAdminClient();
  if (!adminSupabase) return NextResponse.json({ error: "Le service sécurisé de demandes est indisponible." }, { status: 503 });
  const { data: created, error: insertError } = await adminSupabase.from("client_requests").insert({
    user_id: auth.user.id,
    user_email: auth.user.email ?? "",
    project_id: parent.project_id,
    project_title: "Évolution · " + parent.project_title,
    payload: {
      isEvolutionRequest: true,
      evolutionParentRequestId: parent.id,
      evolutionParentProjectId: parent.project_id,
      pctdScopeItems: scopeItems,
      commercialMode: "standalone_service",
    },
    admin_status: "to_review",
  }).select("id,project_id,project_title,created_at").single();
  if (insertError || !created) {
    return NextResponse.json({ error: "La demande d’évolution n’a pas pu être enregistrée." }, { status: 503 });
  }
  return NextResponse.json({
    request: created,
    message: "Ta demande d’évolution a été transmise à MerKora. Le PCTD préparera un devis complémentaire.",
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
