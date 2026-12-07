import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  const origin = request.headers.get("origin"), host = request.headers.get("host");
  try { if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }
  catch { return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }
  await requireMerkoraAdmin();
  const { projectId } = await context.params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Décision invalide." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Décision invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const planVersion = input.planVersion;
  const approvalKind = input.approvalKind;
  const decision = input.decision;
  if (!/^[A-Za-z0-9_-]{3,160}$/.test(projectId) || !Number.isSafeInteger(planVersion) || Number(planVersion) < 1 ||
      !["admin_review", "execution_authorization"].includes(String(approvalKind)) || decision !== "approved") {
    return NextResponse.json({ error: "Version ou validation administrative invalide." }, { status: 400 });
  }
  const session = await getSupabaseServerClient();
  const { data: auth } = session ? await session.auth.getUser() : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });
  const { data: plan, error: planError } = await admin.from("project_memory_plan_versions")
    .select("version,payload_digest,scope_digest").eq("project_id", projectId).eq("version", planVersion).maybeSingle();
  if (planError || !plan || !/^[a-f0-9]{64}$/.test(plan.payload_digest) || !/^[a-f0-9]{64}$/.test(plan.scope_digest)) {
    return NextResponse.json({ error: "Version de plan introuvable ou empreintes invalides." }, { status: 404 });
  }
  const { data: project } = await admin.from("user_projects").select("id,user_id").eq("id", projectId).maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  const { data: existing } = await admin.from("project_memory_approvals").select("id,decision")
    .eq("project_id", projectId).eq("plan_version", planVersion).eq("approval_kind", approvalKind).maybeSingle();
  if (existing?.decision === "approved") return NextResponse.json({ approval: existing, alreadyApproved: true });
  const { data: approval, error } = await admin.from("project_memory_approvals").insert({
    project_id: projectId, plan_version: planVersion, approval_kind: approvalKind, decision: "approved",
    plan_digest: plan.payload_digest, scope_digest: plan.scope_digest, actor_user_id: auth.user.id,
    ai_processing_consent: false, note: typeof input.note === "string" ? input.note.slice(0, 2000) : "",
  }).select("id,approval_kind,decision,created_at").single();
  if (error || !approval) return NextResponse.json({ error: "Enregistrement de la validation impossible." }, { status: 409 });
  return NextResponse.json({ approval }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
