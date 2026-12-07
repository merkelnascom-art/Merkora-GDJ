import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  runFactoryTaskAgent,
  safeArtifactPath,
  selectTaskRequirements,
  type FactoryTaskAgentResult,
} from "@/lib/factory/task-agent";
import type { FactoryTaskDefinition } from "../../../../../supabase/functions/_shared/factory-task-plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalize(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

async function sha256(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalize(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function POST(request: NextRequest) {
  const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const aiGatewayKey = process.env.AI_GATEWAY_API_KEY;
  if (!serviceKey || !supabaseUrl || !aiGatewayKey) {
    return NextResponse.json({ error: "factory_agent_server_configuration_missing" }, { status: 503 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!bearer || !safeEqual(bearer, serviceKey)) {
    return NextResponse.json({ error: "factory_agent_server_auth_required" }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1_000_000) {
    return NextResponse.json({ error: "factory_agent_context_too_large" }, { status: 413 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!isRecord(body) || !isUuid(body.projectId) || !isUuid(body.jobId) ||
      typeof body.workerRunId !== "string" || !/^\d+$/.test(body.workerRunId) ||
      !Number.isInteger(body.workerRunAttempt) || Number(body.workerRunAttempt) < 1 ||
      !isRecord(body.project) || body.project.id !== body.projectId || !isRecord(body.approvedPlan) || !isRecord(body.task) ||
      (body.repair !== undefined && typeof body.repair !== "boolean") ||
      !Array.isArray(body.priorResults) || !Array.isArray(body.existingFiles)) {
    return NextResponse.json({ error: "factory_agent_payload_invalid" }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: job, error: jobError } = await admin
    .from("project_factory_jobs")
    .select("id,project_id,status,plan_version,plan_digest,scope_digest,manifest")
    .eq("id", body.jobId).eq("project_id", body.projectId).maybeSingle();
  if (jobError || !job || job.status !== "building" || !isRecord(job.manifest) ||
      job.manifest.workerRunId !== body.workerRunId ||
      job.manifest.workerRunAttempt !== body.workerRunAttempt ||
      !isRecord(job.manifest.taskPlan) || !Array.isArray(job.manifest.taskPlan.tasks)) {
    return NextResponse.json({ error: "factory_agent_job_claim_invalid" }, { status: 409 });
  }

  const task = body.task as unknown as FactoryTaskDefinition;
  const definition = job.manifest.taskPlan.tasks.find((item) =>
    isRecord(item) && item.key === task.key
  );
  const isRepair = body.repair === true;
  const taskPlan = job.manifest.taskPlan as Record<string, unknown>;
  let compiledRequirements;
  try {
    compiledRequirements = selectTaskRequirements(task, taskPlan.requirements);
  } catch {
    return NextResponse.json({ error: "factory_agent_compiled_requirements_invalid" }, { status: 409 });
  }
  if (!definition || canonicalize(definition) !== canonicalize(task) ||
      task.externalSideEffect === true || (isRepair && task.kind !== "verification")) {
    return NextResponse.json({ error: "factory_agent_task_not_in_approved_plan" }, { status: 409 });
  }

  const { data: taskRow, error: taskRowError } = await admin
    .from("project_factory_tasks")
    .select("state,external_side_effect")
    .eq("job_id", job.id).eq("project_id", job.project_id)
    .eq("task_key", task.key).maybeSingle();
  const expectedTaskState = isRepair ? "completed" : "in_progress";
  if (taskRowError || !taskRow || taskRow.state !== expectedTaskState || taskRow.external_side_effect === true) {
    return NextResponse.json({ error: "factory_agent_task_not_runnable" }, { status: 409 });
  }

  const { data: planRows, error: planError } = await admin
    .from("project_memory_plan_versions")
    .select("payload,payload_digest,scope_digest")
    .eq("project_id", job.project_id).eq("version", job.plan_version).limit(1);
  const approved = planRows?.[0];
  if (planError || !approved || approved.payload_digest !== job.plan_digest ||
      approved.scope_digest !== job.scope_digest ||
      canonicalize(approved.payload) !== canonicalize(body.approvedPlan) ||
      await sha256(approved.payload) !== job.plan_digest) {
    return NextResponse.json({ error: "factory_agent_approved_scope_mismatch" }, { status: 409 });
  }

  if (body.priorResults.length > 20 || body.existingFiles.length > 200) {
    return NextResponse.json({ error: "factory_agent_context_too_large" }, { status: 413 });
  }
  for (const file of body.existingFiles) {
    const allowedRootFile = isRecord(file) &&
      ["package.json", "tsconfig.json", "README.md"].includes(String(file.path));
    const allowedProjectFile = isRecord(file) && typeof file.path === "string" &&
      safeArtifactPath(file.path);
    if (!isRecord(file) || typeof file.path !== "string" || typeof file.content !== "string" ||
        (!allowedRootFile && !allowedProjectFile) || file.content.length > 100_000) {
      return NextResponse.json({ error: "factory_agent_existing_file_invalid" }, { status: 400 });
    }
  }

  try {
    const result: FactoryTaskAgentResult = await runFactoryTaskAgent({
      apiKey: aiGatewayKey,
      model: typeof job.manifest.taskPlannerModel === "string"
        ? job.manifest.taskPlannerModel : "google/gemini-2.5-flash-lite",
      project: body.project,
      approvedPlan: body.approvedPlan,
      task,
      requirements: compiledRequirements,
      priorResults: body.priorResults as Array<{ key: string; summary: string }>,
      existingFiles: body.existingFiles as Array<{ path: string; content: string }>,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "factory_agent_execution_failed";
    const status = message.includes("rate_limited") ? 429 :
      message.includes("gateway") ? 502 : 400;
    return NextResponse.json({ error: message.slice(0, 300) }, { status });
  }
}
