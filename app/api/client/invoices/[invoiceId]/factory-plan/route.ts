import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
type Row = Record<string, unknown>;
const isRecord = (value: unknown): value is Row => Boolean(value && typeof value === "object" && !Array.isArray(value));

async function resolveOwnedPlan(invoiceId: string) {
  const session = await getSupabaseServerClient();
  if (!session) return { response: NextResponse.json({ error: "Connexion requise." }, { status: 401 }) };
  const { data: auth, error: authError } = await session.auth.getUser();
  if (authError || !auth.user) return { response: NextResponse.json({ error: "Connexion requise." }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { response: NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 }) };
  const { data: invoice, error: invoiceError } = await admin.from("client_invoices")
    .select("id,client_user_id,quote_version_id").eq("id", invoiceId).eq("client_user_id", auth.user.id).maybeSingle();
  if (invoiceError || !invoice) return { response: NextResponse.json({ error: "Facture introuvable." }, { status: 404 }) };
  const { data: version } = await admin.from("client_quote_versions").select("id,quote_id")
    .eq("id", invoice.quote_version_id).eq("client_user_id", auth.user.id).maybeSingle();
  if (!version) return { response: NextResponse.json({ error: "Version de devis introuvable." }, { status: 404 }) };
  const { data: quote } = await admin.from("client_quotes").select("id,request_id")
    .eq("id", version.quote_id).eq("client_user_id", auth.user.id).maybeSingle();
  if (!quote) return { response: NextResponse.json({ error: "Devis introuvable." }, { status: 404 }) };
  const { data: request } = await admin.from("client_requests").select("project_id")
    .eq("id", quote.request_id).eq("user_id", auth.user.id).maybeSingle();
  if (!request || typeof request.project_id !== "string") return { response: NextResponse.json({ error: "Projet non relié." }, { status: 409 }) };
  const { data: project } = await admin.from("user_projects").select("id,user_id")
    .eq("id", request.project_id).eq("user_id", auth.user.id).maybeSingle();
  if (!project) return { response: NextResponse.json({ error: "Projet introuvable." }, { status: 404 }) };
  return { admin, user: auth.user, project, invoice, session };
}

export async function GET(_request: NextRequest, context: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = await context.params;
  const resolved = await resolveOwnedPlan(invoiceId);
  if ("response" in resolved) return resolved.response;
  const { data: plan, error } = await resolved.admin.from("project_memory_plan_versions")
    .select("version,payload,payload_digest,scope_digest,created_at")
    .eq("project_id", resolved.project.id).order("version", { ascending: false }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ error: "Lecture du plan impossible." }, { status: 503 });
  if (!plan) return NextResponse.json({ plan: null, approval: null });
  const { data: approval } = await resolved.admin.from("project_memory_approvals")
    .select("id,decision,ai_processing_consent,created_at")
    .eq("project_id", resolved.project.id).eq("plan_version", plan.version)
    .eq("approval_kind", "client_scope").maybeSingle();
  return NextResponse.json({ plan, approval: approval ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, context: { params: Promise<{ invoiceId: string }> }) {
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  try { if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }
  catch { return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }
  const { invoiceId } = await context.params;
  const resolved = await resolveOwnedPlan(invoiceId);
  if ("response" in resolved) return resolved.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Confirmation invalide." }, { status: 400 }); }
  if (!isRecord(body) || body.confirmScope !== true || body.aiProcessingConsent !== true) {
    return NextResponse.json({ error: "Le périmètre et le consentement au traitement IA doivent être confirmés explicitement." }, { status: 422 });
  }
  const { data: plan, error: planError } = await resolved.admin.from("project_memory_plan_versions")
    .select("version,payload_digest,scope_digest").eq("project_id", resolved.project.id)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  if (planError || !plan) return NextResponse.json({ error: "Aucun plan de fabrication n'est encore disponible." }, { status: 409 });
  const { data: existing } = await resolved.admin.from("project_memory_approvals").select("id,decision")
    .eq("project_id", resolved.project.id).eq("plan_version", plan.version)
    .eq("approval_kind", "client_scope").maybeSingle();
  if (existing?.decision === "approved") return NextResponse.json({ approval: existing, alreadyApproved: true });
  const { data: approval, error } = await resolved.admin.from("project_memory_approvals").insert({
    project_id: resolved.project.id, plan_version: plan.version, approval_kind: "client_scope",
    decision: "approved", plan_digest: plan.payload_digest, scope_digest: plan.scope_digest,
    actor_user_id: resolved.user.id, ai_processing_consent: true,
    note: typeof body.note === "string" ? body.note.slice(0, 2000) : "Périmètre et traitement IA confirmés par le client.",
  }).select("id,decision,created_at").single();
  if (error || !approval) return NextResponse.json({ error: "Enregistrement de la confirmation client impossible." }, { status: 409 });
  const { data: outbox } = await resolved.admin.from("gdj_factory_handoff_outbox")
    .select("id").eq("invoice_id", resolved.invoice.id).maybeSingle();
  let dispatchStatus: string | null = null;
  if (outbox?.id) {
    const { data: dispatch } = await resolved.session.functions.invoke("gdj-factory-handoff-dispatcher", {
      body: { outboxId: outbox.id },
    });
    dispatchStatus = dispatch && typeof dispatch.status === "string" ? dispatch.status : "pending_dispatcher_activation";
  }
  return NextResponse.json({ approval, dispatchStatus }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
