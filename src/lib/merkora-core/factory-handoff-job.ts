export type FactoryHandoffLaunchMode = "automatic" | "staff_required";
export type FactoryApprovalKind = "client_scope" | "admin_review" | "execution_authorization";

export interface VerifiedFactoryApproval {
  id: string;
  kind: FactoryApprovalKind;
  actorUserId: string;
  aiProcessingConsent: boolean;
}

export interface VerifiedFactoryHandoff {
  outboxId: string;
  invoiceId: string;
  clientUserId: string;
  projectId: string;
  planVersion: number;
  planDigest: string;
  scopeDigest: string;
  approvals: readonly VerifiedFactoryApproval[];
  launchMode: FactoryHandoffLaunchMode;
}

export interface FactoryJobPayload {
  job: {
    project_id: string;
    plan_version: number;
    plan_digest: string;
    scope_digest: string;
    status: "queued";
    manifest: {
      source: "gdj_invoice_payment";
      outboxId: string;
      invoiceId: string;
      clientUserId: string;
      launchMode: FactoryHandoffLaunchMode;
    };
    requested_by: string;
    authorized_by: string;
    approval_ids: string[];
    correlation_id: string;
  };
  tasks: Array<{
    task_key: string;
    state: "not_started";
    dependencies: string[];
    evidence_required: boolean;
    external_side_effect: boolean;
    result_is_known: boolean;
  }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DIGEST = /^[a-f0-9]{64}$/;
const REQUIRED_APPROVALS: readonly FactoryApprovalKind[] = [
  "client_scope",
  "admin_review",
  "execution_authorization",
];

function requireUuid(value: string, label: string): void {
  if (!UUID.test(value)) throw new Error(`Identifiant ${label} invalide.`);
}

/**
 * Builds the stable job/task payload only from server-verified commercial and
 * approval records. The outbox UUID doubles as the unique project correlation
 * key, so retries resolve to the same factory job.
 */
export function buildFactoryJobPayload(
  handoff: VerifiedFactoryHandoff,
): FactoryJobPayload {
  requireUuid(handoff.outboxId, "outbox");
  requireUuid(handoff.invoiceId, "facture");
  requireUuid(handoff.clientUserId, "client");
  if (!/^[A-Za-z0-9_-]{3,100}$/.test(handoff.projectId)) {
    throw new Error("Identifiant projet invalide.");
  }
  if (!Number.isSafeInteger(handoff.planVersion) || handoff.planVersion < 1) {
    throw new Error("Version du plan invalide.");
  }
  if (!DIGEST.test(handoff.planDigest) || !DIGEST.test(handoff.scopeDigest)) {
    throw new Error("Empreinte du plan ou du périmètre invalide.");
  }
  if (handoff.launchMode !== "automatic" && handoff.launchMode !== "staff_required") {
    throw new Error("Mode de lancement invalide.");
  }

  const byKind = new Map<FactoryApprovalKind, VerifiedFactoryApproval>();
  for (const approval of handoff.approvals) {
    if (!REQUIRED_APPROVALS.includes(approval.kind)) continue;
    requireUuid(approval.id, "validation");
    requireUuid(approval.actorUserId, "acteur de validation");
    if (byKind.has(approval.kind)) {
      throw new Error(`Validation ${approval.kind} ambiguë : plusieurs décisions correspondent au même plan.`);
    }
    byKind.set(approval.kind, approval);
  }

  const missing = REQUIRED_APPROVALS.filter((kind) => !byKind.has(kind));
  if (missing.length > 0) {
    throw new Error(`Approbation obligatoire manquante : ${missing.join(", ")}.`);
  }

  const clientApproval = byKind.get("client_scope");
  if (clientApproval?.aiProcessingConsent !== true) {
    throw new Error("Consentement client au traitement IA manquant.");
  }

  const adminApproval = byKind.get("admin_review");
  if (!adminApproval) throw new Error("Approbation administrative manquante.");

  const tasks: FactoryJobPayload["tasks"] = [
    {
      task_key: "prepare_specification",
      state: "not_started",
      dependencies: [],
      evidence_required: true,
      external_side_effect: false,
      result_is_known: true,
    },
    {
      task_key: "generate_application",
      state: "not_started",
      dependencies: ["prepare_specification"],
      evidence_required: true,
      external_side_effect: false,
      result_is_known: true,
    },
    {
      task_key: "run_quality_checks",
      state: "not_started",
      dependencies: ["generate_application"],
      evidence_required: true,
      external_side_effect: false,
      result_is_known: true,
    },
    {
      task_key: "repair_and_retest",
      state: "not_started",
      dependencies: ["run_quality_checks"],
      evidence_required: true,
      external_side_effect: false,
      result_is_known: true,
    },
    {
      task_key: "human_delivery_review",
      state: "not_started",
      dependencies: ["repair_and_retest"],
      evidence_required: true,
      external_side_effect: true,
      result_is_known: true,
    },
  ];

  return {
    job: {
      project_id: handoff.projectId,
      plan_version: handoff.planVersion,
      plan_digest: handoff.planDigest,
      scope_digest: handoff.scopeDigest,
      status: "queued",
      manifest: {
        source: "gdj_invoice_payment",
        outboxId: handoff.outboxId,
        invoiceId: handoff.invoiceId,
        clientUserId: handoff.clientUserId,
        launchMode: handoff.launchMode,
      },
      requested_by: handoff.clientUserId,
      authorized_by: adminApproval.actorUserId,
      approval_ids: REQUIRED_APPROVALS.map((kind) => String(byKind.get(kind)?.id)),
      correlation_id: handoff.outboxId,
    },
    tasks,
  };
}
