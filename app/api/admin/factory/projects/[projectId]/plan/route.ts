import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { buildFactoryScope } from "@/lib/factory/plan-scope";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const isRecord = (value: unknown): value is Row => Boolean(value && typeof value === "object" && !Array.isArray(value));
const canonical = (value: unknown): string => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Valeur numérique non finie.");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (isRecord(value)) return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  throw new Error("Contenu de plan invalide.");
};
const digest = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");

export async function GET(_request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  await requireMerkoraAdmin();
  const { projectId } = await context.params;
  if (!/^[A-Za-z0-9_-]{3,160}$/.test(projectId)) return NextResponse.json({ error: "Identifiant projet invalide." }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });
  const { data: project, error: projectError } = await admin.from("user_projects").select("id").eq("id", projectId).maybeSingle();
  if (projectError || !project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  const { data: plan, error } = await admin.from("project_memory_plan_versions").select("version,payload,payload_digest,scope_digest,created_at").eq("project_id", projectId).order("version", { ascending: false }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ error: "Lecture du plan impossible." }, { status: 503 });
  if (!plan) return NextResponse.json({ plan: null, approvals: [] }, { headers: { "Cache-Control": "no-store" } });
  const { data: approvals, error: approvalError } = await admin.from("project_memory_approvals").select("approval_kind,decision,ai_processing_consent,created_at").eq("project_id", projectId).eq("plan_version", plan.version);
  if (approvalError) return NextResponse.json({ error: "Lecture des validations impossible." }, { status: 503 });
  return NextResponse.json({ plan, approvals: approvals ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
export async function POST(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }
  catch { return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 }); }
  await requireMerkoraAdmin();
  const session = await getSupabaseServerClient();
  const { data: auth } = session ? await session.auth.getUser() : { data: { user: null } };
  if (!auth.user) return NextResponse.json({ error: "Connexion administrateur requise." }, { status: 401 });
  const { projectId } = await context.params;
  if (!/^[A-Za-z0-9_-]{3,160}$/.test(projectId)) return NextResponse.json({ error: "Identifiant projet invalide." }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });

  const { data: project, error: projectError } = await admin.from("user_projects")
    .select("id,user_id,title").eq("id", projectId).maybeSingle();
  if (projectError || !project) return NextResponse.json({ error: "Projet durable introuvable." }, { status: 404 });

  const { data: dossier, error: dossierError } = await admin.from("user_project_dossiers")
    .select("id,user_id,title,version,payload,journey,updated_at")
    .eq("user_id", project.user_id)
    .eq("payload->>conversationId", projectId)
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (dossierError || !dossier || !isRecord(dossier.payload)) {
    return NextResponse.json({ error: "Dossier source du client introuvable." }, { status: 404 });
  }

  const source = dossier.payload;
  let includedScope;
  try {
    includedScope = buildFactoryScope(source.evidence);
  } catch (error) {
    const code = error instanceof Error ? error.message : "factory_dossier_compilation_failed";
    return NextResponse.json({
      error: code,
      message: "Le dossier doit être consolidé avant fabrication. Aucune preuve n'a été supprimée.",
    }, { status: 413 });
  }

  if (!includedScope.length) return NextResponse.json({ error: "Aucun élément validé du dossier ne peut encore constituer le périmètre." }, { status: 422 });

  const planPayload = {
    schemaVersion: 1,
    status: "draft_for_review",
    projectId,
    projectTitle: String(project.title ?? dossier.title).slice(0, 160),
    sourceDossier: { id: dossier.id, version: Number(dossier.version), journey: dossier.journey ?? "drt" },
    summary: typeof source.summary === "string" ? source.summary : null,
    originalDescription: typeof source.originalDescription === "string" ? source.originalDescription : null,
    includedScope,
    unresolvedQuestions: Array.isArray(source.unresolvedQuestions) ? source.unresolvedQuestions : [],
    contradictions: Array.isArray(source.contradictions) ? source.contradictions : [],
    explicitUnknowns: Array.isArray(source.unknowns) ? source.unknowns : [],
    sourceDossierUpdatedAt: dossier.updated_at ?? null,
    generationMethod: "validated_dossier_evidence_only",
  };
  if (Buffer.byteLength(JSON.stringify(planPayload), "utf8") > 120000) {
    return NextResponse.json({ error: "Le dossier dépasse la capacité de compilation intégrale. Aucune information n’a été tronquée ; il faut le consolider avant fabrication." }, { status: 413 });
  }
  const payloadDigest = digest(planPayload);
  const scopeDigest = digest(includedScope);

  const { data: latest, error: latestError } = await admin.from("project_memory_plan_versions")
    .select("version,payload_digest,scope_digest,payload")
    .eq("project_id", projectId).order("version", { ascending: false }).limit(1).maybeSingle();
  if (latestError) return NextResponse.json({ error: "Lecture des versions de plan impossible." }, { status: 503 });
  if (latest && latest.payload_digest === payloadDigest && latest.scope_digest === scopeDigest) {
    return NextResponse.json({ plan: latest, alreadyExists: true });
  }
  const version = Number(latest?.version ?? 0) + 1;
  const { data: created, error: createError } = await admin.from("project_memory_plan_versions").insert({
    project_id: projectId,
    version,
    payload: planPayload,
    payload_digest: payloadDigest,
    scope_digest: scopeDigest,
    created_by: auth.user.id,
  }).select("version,payload,payload_digest,scope_digest,created_at").single();
  if (createError || !created) return NextResponse.json({ error: "Enregistrement de la version de plan impossible." }, { status: 503 });
  return NextResponse.json({ plan: created, alreadyExists: false }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
