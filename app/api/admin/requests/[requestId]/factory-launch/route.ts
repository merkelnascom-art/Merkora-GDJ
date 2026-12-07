import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function POST(request: NextRequest, context: { params: Promise<{ requestId: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  await requireMerkoraAdmin();

  const { requestId } = await context.params;
  if (!UUID.test(requestId)) return NextResponse.json({ error: "Identifiant de demande invalide." }, { status: 400 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Configuration invalide." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Configuration invalide." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const launchMode = input.launchMode;
  const confirmExternalBudget = input.confirmExternalBudget === true;
  const staffActionRequested = input.staffActionRequested === true;
  const budgetLimit = input.dispatchBudgetLimitXof;
  if (launchMode !== "automatic" && launchMode !== "staff_required") {
    return NextResponse.json({ error: "Choisis un mode de lancement valide." }, { status: 400 });
  }
  if (confirmExternalBudget && (typeof budgetLimit !== "number" || !Number.isSafeInteger(budgetLimit) || budgetLimit <= 0)) {
    return NextResponse.json({ error: "Un plafond de budget positif est obligatoire pour confirmer le Sandbox." }, { status: 400 });
  }
  if (!confirmExternalBudget && budgetLimit !== undefined && budgetLimit !== null) {
    return NextResponse.json({ error: "Le plafond doit être omis si le budget externe n'est pas autorisé." }, { status: 400 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion à la base indisponible." }, { status: 503 });

  const { data: configured, error: configureError } = await supabase.rpc("gdj_admin_configure_factory_launch", {
    p_request_id: requestId,
    p_launch_mode: launchMode,
    p_confirm_external_budget: confirmExternalBudget,
    p_dispatch_budget_limit_xof: confirmExternalBudget ? Number(budgetLimit) : null,
  });
  if (configureError) {
    const missing = ["42883", "PGRST202"].includes(configureError.code ?? "");
    return NextResponse.json({
      error: missing
        ? "La configuration du lancement hybride attend sa migration SQL."
        : "La configuration du lancement n'a pas été enregistrée.",
    }, { status: missing ? 503 : 409 });
  }

  const { data: quote, error: quoteError } = await supabase.from("client_quotes")
    .select("id").eq("request_id", requestId).maybeSingle();
  if (quoteError) return NextResponse.json({ configured, dispatch: [], warning: "Impossible de relire les factures associées." }, { status: 200 });
  if (!quote) return NextResponse.json({ configured, dispatch: [] });

  const { data: versions, error: versionsError } = await supabase.from("client_quote_versions")
    .select("id").eq("quote_id", quote.id);
  if (versionsError || !versions?.length) return NextResponse.json({ configured, dispatch: [] });

  const { data: invoices, error: invoicesError } = await supabase.from("client_invoices")
    .select("id").in("quote_version_id", versions.map((version) => version.id));
  if (invoicesError || !invoices?.length) return NextResponse.json({ configured, dispatch: [] });

  const { data: outboxes, error: outboxError } = await supabase.from("gdj_factory_handoff_outbox")
    .select("id,status").in("invoice_id", invoices.map((invoice) => invoice.id));
  if (outboxError) return NextResponse.json({ configured, dispatch: [], warning: "Lecture de la file de lancement impossible." });

  const dispatch = [];
  for (const outbox of outboxes ?? []) {
    if (["dispatched", "dispatch_unknown", "completed", "blocked"].includes(String(outbox.status))) continue;
    const { data, error } = await supabase.functions.invoke("gdj-factory-handoff-dispatcher", {
      body: { outboxId: outbox.id, staffActionRequested },
    });
    dispatch.push({
      outboxId: outbox.id,
      status: !error && data && typeof data.status === "string" ? data.status : "pending_dispatcher_activation",
      // Keep the dispatcher failure visible to administrators instead of
      // collapsing missing deployment, invocation and runtime errors into
      // the same opaque pending status.
      ...(error ? { dispatcherError: String(error.message ?? "Invocation du dispatcher impossible.").slice(0, 240) } : {}),
      ...(data && typeof data === "object" && typeof data.reason === "string" ? { reason: data.reason } : {}),
      ...(data && typeof data === "object" && typeof data.error === "string" ? { dispatcherError: data.error } : {}),
      ...(data && typeof data === "object" && typeof data.message === "string" ? { message: data.message } : {}),
      ...(data && typeof data === "object" && typeof data.taskCount === "number" ? { taskCount: data.taskCount } : {}),
      ...(data && typeof data === "object" && data.taskPlanReady === true ? { taskPlanReady: true } : {}),
      ...(data && typeof data === "object" && data.executionStarted === false ? { executionStarted: false } : {}),
    });
  }

  return NextResponse.json({ configured, dispatch }, { headers: { "Cache-Control": "no-store" } });
}
