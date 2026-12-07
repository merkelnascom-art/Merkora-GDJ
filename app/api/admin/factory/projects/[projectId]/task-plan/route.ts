import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ projectId: string }> },
) {
  await requireMerkoraAdmin();
  const { projectId } = await context.params;
  if (!/^[A-Za-z0-9_-]{3,160}$/.test(projectId)) {
    return NextResponse.json({ error: "Identifiant projet invalide." }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });

  const { data: job, error: jobError } = await admin
    .from("project_factory_jobs")
    .select("id,plan_version,status,manifest,created_at,updated_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (jobError) return NextResponse.json({ error: "Lecture du travail de fabrication impossible." }, { status: 503 });
  if (!job) return NextResponse.json({ job: null, taskPlan: null, tasks: [] }, { headers: { "Cache-Control": "no-store" } });

  const manifest = isRecord(job.manifest) ? job.manifest : {};
  const { data: tasks, error: tasksError } = await admin
    .from("project_factory_tasks")
    .select("id,task_key,state,dependencies,evidence_required,external_side_effect,result_is_known,attempt_count,last_error_safe")
    .eq("job_id", job.id)
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  if (tasksError) return NextResponse.json({ error: "Lecture des tâches de fabrication impossible." }, { status: 503 });

  return NextResponse.json({
    job: { id: job.id, planVersion: job.plan_version, status: job.status, createdAt: job.created_at, updatedAt: job.updated_at },
    taskPlan: isRecord(manifest.taskPlan) ? manifest.taskPlan : null,
    taskPlanDigest: typeof manifest.taskPlanDigest === "string" ? manifest.taskPlanDigest : null,
    taskPlannerModel: typeof manifest.taskPlannerModel === "string" ? manifest.taskPlannerModel : null,
    taskPlanCreatedAt: typeof manifest.taskPlanCreatedAt === "string" ? manifest.taskPlanCreatedAt : null,
    build: {
      result: typeof manifest.buildResult === "string" ? manifest.buildResult : null,
      stage: typeof manifest.buildStage === "string" ? manifest.buildStage : null,
      implementationLevel: typeof manifest.implementationLevel === "string" ? manifest.implementationLevel : null,
      taskGraphComplete: manifest.taskGraphComplete === true,
      awaitingHumanApproval: manifest.awaitingHumanApproval === true,
      deliveryRequiresHumanReview: manifest.deliveryRequiresHumanReview === true,
      sourceDigest: typeof manifest.sourceDigest === "string" ? manifest.sourceDigest : null,
      reportDigest: typeof manifest.reportDigest === "string" ? manifest.reportDigest : null,
      deliveryApprovedAt: typeof manifest.deliveryApprovedAt === "string" ? manifest.deliveryApprovedAt : null,
      deliveredAt: typeof manifest.deliveredAt === "string" ? manifest.deliveredAt : null,
    },
    tasks: tasks ?? [],
  }, { headers: { "Cache-Control": "no-store" } });
}
