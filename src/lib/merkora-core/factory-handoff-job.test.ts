import { describe, expect, it } from "vitest";
import { buildFactoryJobPayload, type VerifiedFactoryHandoff } from "./factory-handoff-job";

const handoff: VerifiedFactoryHandoff = {
  outboxId: "d1c2d3e4-f567-4890-8abc-1234567890ab",
  invoiceId: "a1c2d3e4-f567-4890-8abc-1234567890ab",
  clientUserId: "b1c2d3e4-f567-4890-8abc-1234567890ab",
  projectId: "MK-PROJECT-001",
  planVersion: 3,
  planDigest: "a".repeat(64),
  scopeDigest: "b".repeat(64),
  approvals: [
    { id: "c1c2d3e4-f567-4890-8abc-1234567890ab", kind: "client_scope", actorUserId: "b1c2d3e4-f567-4890-8abc-1234567890ab", aiProcessingConsent: true },
    { id: "c2c2d3e4-f567-4890-8abc-1234567890ab", kind: "admin_review", actorUserId: "e1c2d3e4-f567-4890-8abc-1234567890ab", aiProcessingConsent: false },
    { id: "c3c2d3e4-f567-4890-8abc-1234567890ab", kind: "execution_authorization", actorUserId: "e1c2d3e4-f567-4890-8abc-1234567890ab", aiProcessingConsent: false },
  ],
  launchMode: "automatic",
};

describe("buildFactoryJobPayload", () => {
  it("builds one idempotent job and the complete five-task dependency chain from verified handoff data", () => {
    const result = buildFactoryJobPayload(handoff);
    expect(result.job).toMatchObject({
      project_id: handoff.projectId,
      plan_version: 3,
      plan_digest: "a".repeat(64),
      scope_digest: "b".repeat(64),
      status: "queued",
      requested_by: handoff.clientUserId,
      authorized_by: "e1c2d3e4-f567-4890-8abc-1234567890ab",
      approval_ids: handoff.approvals.map((approval) => approval.id),
      correlation_id: handoff.outboxId,
    });
    expect(result.job.manifest).toMatchObject({
      source: "gdj_invoice_payment",
      outboxId: handoff.outboxId,
      invoiceId: handoff.invoiceId,
      launchMode: "automatic",
    });
    expect(result.tasks).toHaveLength(5);
    expect(result.tasks.map((task) => task.task_key)).toEqual([
      "prepare_specification",
      "generate_application",
      "run_quality_checks",
      "repair_and_retest",
      "human_delivery_review",
    ]);
    expect(result.tasks[1].dependencies).toEqual(["prepare_specification"]);
    expect(result.tasks[4].external_side_effect).toBe(true);
  });

  it("does not silently select an approval when a required approval is missing", () => {
    expect(() => buildFactoryJobPayload({
      ...handoff,
      approvals: handoff.approvals.filter((approval) => approval.kind !== "execution_authorization"),
    })).toThrow(/approbation/i);
  });

  it("requires explicit client AI-processing consent", () => {
    expect(() => buildFactoryJobPayload({
      ...handoff,
      approvals: handoff.approvals.map((approval) =>
        approval.kind === "client_scope" ? { ...approval, aiProcessingConsent: false } : approval,
      ),
    })).toThrow(/consentement/i);
  });

  it("rejects invalid identifiers and digests before a database insert can be attempted", () => {
    expect(() => buildFactoryJobPayload({ ...handoff, outboxId: "not-a-uuid" }))
      .toThrow(/identifiant/i);
    expect(() => buildFactoryJobPayload({ ...handoff, planDigest: "bad" }))
      .toThrow(/empreinte/i);
  });
});
