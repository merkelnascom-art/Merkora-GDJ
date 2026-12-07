// @ts-ignore -- the pinned Sandbox SDK is installed only in the dedicated worker workflow.
import { Sandbox } from "@vercel/sandbox";
import { generateProjectSource } from "../src/lib/factory/project-generator";
import { createProjectArchive } from "../src/lib/factory/project-archive";
import { createProjectMemoryDigest } from "../src/lib/factory/project-memory-digest";
import { validateGeneratedProjectSource } from "../src/lib/factory/validate-generated-source";
import { executeFactoryTaskGraph } from "../src/lib/factory/task-executor";
import { findFactoryArtifactConflict } from "../src/lib/factory/task-artifact-ownership";
import type { FactoryTaskAgentResult } from "../src/lib/factory/task-agent";
import type { FactoryTaskDefinition } from "../supabase/functions/_shared/factory-task-plan";

const AUDIENCE = "merkora-gdj-factory";
const MAX_LOG_LENGTH = 12_000;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configuration worker manquante : ${name}`);
  return value;
}

function slug(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
}

function limit(value: string): string {
  return value.slice(-MAX_LOG_LENGTH);
}

async function getGitHubOidcToken(): Promise<string> {
  const requestUrl = required("ACTIONS_ID_TOKEN_REQUEST_URL");
  const requestToken = required("ACTIONS_ID_TOKEN_REQUEST_TOKEN");
  const separator = requestUrl.includes("?") ? "&" : "?";
  const response = await fetch(`${requestUrl}${separator}audience=${encodeURIComponent(AUDIENCE)}`, {
    headers: { Authorization: `Bearer ${requestToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub OIDC request failed: ${response.status}`);
  const payload = await response.json() as { value?: string };
  if (typeof payload.value !== "string" || payload.value.split(".").length !== 3) {
    throw new Error("GitHub OIDC token response is invalid.");
  }
  return payload.value;
}

async function callWorker(url: string, token: string, body: Record<string, unknown>, timeoutMs = 60_000) {
  const response = await fetch(`${url.replace(/\/$/, "")}/functions/v1/factory-worker`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Factory worker API failed: ${response.status}`);
  }
  return payload;
}


async function runFactoryTaskAgent(input: {
  supabaseUrl: string;
  token: string;
  projectId: string;
  jobId: string;
  workerRunId: string;
  workerRunAttempt: number;
  project: Record<string, unknown>;
  approvedPlan: Record<string, unknown>;
  task: FactoryTaskDefinition;
  priorResults: Array<{ key: string; summary: string }>;
  existingFiles: Array<{ path: string; content: string }>;
  repair?: boolean;
}): Promise<FactoryTaskAgentResult> {
  const result = await callWorker(input.supabaseUrl, input.token, {
    action: "agent",
    projectId: input.projectId,
    jobId: input.jobId,
    workerRunId: input.workerRunId,
    workerRunAttempt: input.workerRunAttempt,
    project: input.project,
    approvedPlan: input.approvedPlan,
    task: input.task,
    priorResults: input.priorResults,
    existingFiles: input.existingFiles,
    ...(input.repair ? { repair: true } : {}),
  }, 120_000);
  if (typeof result.ok !== "boolean" || typeof result.summary !== "string" ||
      !Array.isArray(result.files) || !Array.isArray(result.evidence)) {
    throw new Error("Factory agent returned an invalid structured result.");
  }
  return result as unknown as FactoryTaskAgentResult;
}

async function runSandbox(files: Array<{ path: string; content: string }>) {
  const sandbox = await Sandbox.create({
    token: required("VERCEL_TOKEN"),
    teamId: required("VERCEL_TEAM_ID"),
    projectId: required("VERCEL_PROJECT_ID"),
    timeout: 300_000,
    persistent: false,
    resources: { vcpus: 1 },
    networkPolicy: { allow: { "registry.npmjs.org": [] } },
  });

  try {
    await sandbox.writeFiles(files.map((file) => ({
      path: file.path,
      content: Buffer.from(file.content, "utf8"),
    })));

    const logs: string[] = [];
    const run = async (cmd: string, args: string[]) => {
      const result = await sandbox.runCommand({ cmd, args, cwd: "/vercel/sandbox" });
      const stdout = await result.stdout();
      const stderr = await result.stderr();
      logs.push([stdout, stderr].filter(Boolean).join("\n"));
      return result.exitCode;
    };

    const installExit = await run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"]);
    if (installExit !== 0) {
      return { ok: false, stage: "install", reason: "L'installation des dépendances a échoué.", logs: limit(logs.join("\n")) };
    }

    await sandbox.update({ networkPolicy: "deny-all" });

    const typecheckExit = await run("npm", ["run", "typecheck"]);
    if (typecheckExit !== 0) {
      return { ok: false, stage: "typecheck", reason: "Le contrôle TypeScript a détecté des erreurs.", logs: limit(logs.join("\n")) };
    }

    const testExit = await run("npm", ["test"]);
    if (testExit !== 0) {
      return { ok: false, stage: "test", reason: "Les tests du projet ont échoué.", logs: limit(logs.join("\n")) };
    }

    const buildExit = await run("npm", ["run", "build"]);
    if (buildExit !== 0) {
      return { ok: false, stage: "build", reason: "La compilation Next.js a échoué.", logs: limit(logs.join("\n")) };
    }

    return { ok: true, stage: "completed", reason: null, logs: limit(logs.join("\n")) };
  } finally {
    await sandbox.stop().catch(() => undefined);
  }
}

async function main() {
  const supabaseUrl = required("SUPABASE_URL");
  const projectId = required("PROJECT_ID");
  const jobId = required("JOB_ID");
  // Validate all external credentials before obtaining a job lease.
  required("VERCEL_TOKEN");
  required("VERCEL_TEAM_ID");
  required("VERCEL_PROJECT_ID");

  if (!/^[A-Za-z0-9_-]{3,100}$/.test(projectId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId)) {
    throw new Error("Project or factory job identifier is invalid.");
  }

  const token = await getGitHubOidcToken();
  const claim = await callWorker(supabaseUrl, token, { action: "claim", projectId, jobId });
  if (claim.claimed !== true || !claim.project || !claim.plan || !Array.isArray(claim.tasks)) {
    throw new Error("The factory job was not claimed with a complete approved payload.");
  }
  const workerRunId = typeof claim.workerRunId === "string" && /^\d+$/.test(claim.workerRunId)
    ? claim.workerRunId : "";
  const workerRunAttempt = Number(claim.workerRunAttempt);
  if (!workerRunId || !Number.isSafeInteger(workerRunAttempt) || workerRunAttempt < 1) {
    throw new Error("The factory claim is missing its trusted GitHub OIDC run identity.");
  }

  try {
  const project = claim.project as Record<string, unknown>;
  const plan = claim.plan as Record<string, unknown>;
  const taskPlan = claim.taskPlan as { tasks?: FactoryTaskDefinition[] };
  const taskDefinitions = taskPlan.tasks;
  if (!Array.isArray(taskDefinitions) || taskDefinitions.length < 1 || taskDefinitions.length > 500) {
    throw new Error("The AI-authored task plan is unavailable.");
  }

  let source = generateProjectSource({
    projectName: String(project.title ?? "Projet MerKora"),
    projectDescription: `${String(project.problem ?? "")} Objectif : ${String(project.desired_outcome ?? "")}`.slice(0, 500),
    domainId: typeof plan.domainId === "string" ? plan.domainId : null,
    domainLabel: typeof plan.domainLabel === "string" ? plan.domainLabel : String(plan.domain ?? "Domaine à confirmer"),
    specializationId: typeof plan.specializationId === "string" ? plan.specializationId : null,
    modules: [],
  });
  const generatedFiles = new Map(source.files.map((file) => [file.path, file.content]));
  const artifactOwners = new Map<string, string>();
  const taskDefinitionsByKey = new Map(taskDefinitions.map((task) => [task.key, task]));
  const execution = await executeFactoryTaskGraph({
    tasks: taskDefinitions,
    maxAttempts: 2,
    onStateChange: async (taskKey, state, detail) => {
      await callWorker(supabaseUrl, token, {
        action: "progress", projectId, jobId, taskKey, state, detail,
      });
    },
    execute: async (task, priorResults, attempt, previousFailure) => {
      const result = await runFactoryTaskAgent({
        supabaseUrl,
        token,
        projectId,
        jobId,
        workerRunId: workerRunId,
        workerRunAttempt: workerRunAttempt,
        project,
        approvedPlan: plan,
        task,
        priorResults: [
          ...Array.from(priorResults, ([key, value]) => ({ key, summary: value.summary })),
          ...(previousFailure ? [{ key: `previous_attempt_${attempt - 1}_failed`, summary: previousFailure }] : []),
        ],
        existingFiles: Array.from(generatedFiles, ([path, content]) => ({ path, content })),
      });
      if (!result.ok) {
        return { ok: false, summary: result.summary, evidence: result.evidence };
      }
      const conflict = findFactoryArtifactConflict(
        task,
        result.files.map((file) => file.path),
        taskDefinitionsByKey,
        artifactOwners,
      );
      if (conflict) {
        return {
          ok: false,
          summary: `factory_artifact_path_conflict:${conflict.path}:owned_by:${conflict.ownerTaskKey}`,
          evidence: [],
        };
      }
      for (const file of result.files) {
        artifactOwners.set(file.path, task.key);
        generatedFiles.set(file.path, file.content);
      }
      return { ok: true, summary: result.summary, evidence: result.evidence };
    },
  });

  const rebuildSource = () => {
    const files = Array.from(generatedFiles, ([path, content]) => ({ path, content }));
    const totalBytes = files.reduce((total, file) => total + Buffer.byteLength(file.content, "utf8"), 0);
    if (files.length < 6 || files.length > 200 || totalBytes > 900_000) {
      throw new Error("Generated project exceeds the safe artifact size limits.");
    }
    const digest = createProjectMemoryDigest({ generatorVersion: "merkora-ai-task-execution/1.0.0", files });
    source = {
      ...source,
      generatorVersion: "merkora-ai-task-execution/1.0.0",
      files,
      digest,
    };
    const validation = validateGeneratedProjectSource(source);
    if (!validation.ok) {
      throw new Error(`factory_generated_source_invalid:${validation.reason}`);
    }
  };
  rebuildSource();

  let build = await runSandbox(source.files);
  let repairAttempts = 0;
  // A failed isolated build gets a bounded AI repair pass using the project's
  // own verification task; no deployment or external side effect is permitted.
  const verificationTask = taskDefinitions.find((task) => task.kind === "verification");
  for (let repairAttempt = 0; !build.ok && verificationTask && repairAttempt < 2; repairAttempt += 1) {
    repairAttempts += 1;
    const repair = await runFactoryTaskAgent({
      supabaseUrl,
      token,
      projectId,
      jobId,
      workerRunId: workerRunId,
      workerRunAttempt: workerRunAttempt,
      project,
      approvedPlan: plan,
      task: verificationTask,
      repair: true,
      priorResults: [
        ...execution.records.map((record) => ({ key: record.key, summary: record.summary })),
        {
          key: `isolated_build_failure_attempt_${repairAttempt + 1}`,
          summary: `Repair only the concrete isolated build failure at stage ${build.stage}. Do not expand approved scope. Logs:\n${limit(build.logs)}`,
        },
      ],
      existingFiles: Array.from(generatedFiles, ([path, content]) => ({ path, content })),
    });
    for (const file of repair.files) generatedFiles.set(file.path, file.content);
    const verificationRecord = execution.records.find((record) => record.key === verificationTask.key);
    if (verificationRecord) {
      verificationRecord.summary = `${verificationRecord.summary} Repair pass ${repairAttempt + 1}: ${repair.summary}`.slice(0, 2000);
      verificationRecord.evidence.push(...repair.evidence);
      if (verificationRecord.evidence.length > 10) verificationRecord.evidence.length = 10;
    }
    rebuildSource();
    build = await runSandbox(source.files);
  }

  const archive = createProjectArchive(source);
  const hasFailedTasks = execution.records.some((record) => record.state === "failed");
  const hasApprovalTasks = execution.records.some((record) => record.state === "awaiting_approval");
  const hasBlockedTasks = execution.records.some((record) => record.state === "blocked");
  const passed = build.ok && !hasFailedTasks && (!hasBlockedTasks || hasApprovalTasks);
  const report = {
    schemaVersion: 2,
    projectId,
    jobId,
    planVersion: claim.planVersion,
    sourceDigest: source.digest,
    generatorVersion: source.generatorVersion,
    moduleIds: source.moduleIds,
    domainId: source.domainId,
    domainLabel: source.domainLabel,
    specializationId: source.specializationId,
    fileCount: source.files.length,
    result: passed ? "passed" : "failed",
    stage: build.stage,
    reason: build.reason,
    logs: limit(build.logs),
    generatedAt: new Date().toISOString(),
    delivery: "not_deployed_human_review_required",
    implementationLevel: "project_specific_ai_generated",
    taskResults: execution.records,
    taskGraphComplete: execution.complete,
    awaitingHumanApproval: hasApprovalTasks,
    repairAttempts,
  };

  const completed = await callWorker(supabaseUrl, token, {
    action: "complete",
    projectId,
    jobId,
    report,
    source,
    archiveBase64: Buffer.from(archive.bytes).toString("base64"),
  });

  if (completed.completed !== true) throw new Error("The factory result was not persisted.");
  if (!passed) throw new Error(build.reason ?? "Factory task graph or isolated build failed.");
  if (hasApprovalTasks) {
    console.log("Project build saved; one or more external-effect tasks are held for human approval.");
    return;
  }
  console.log("MerKora project-specific task graph executed; build evidence persisted; human delivery review remains required.");
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 500) : "worker_execution_failed";
    try {
      await callWorker(supabaseUrl, token, {
        action: "fail", projectId, jobId, reason,
      });
    } catch {
      console.error("Worker failed after claiming the job; administrator reconciliation is required.");
    }
    throw error;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Factory worker failed.");
  process.exitCode = 1;
});
