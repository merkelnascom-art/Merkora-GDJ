import { describe, expect, it } from "vitest";
import { validateFactoryTaskPlan } from "../../../supabase/functions/_shared/factory-task-plan";
import { buildFactoryJobPayload } from "../../../supabase/functions/_shared/factory-handoff-job";

const scope = [{ id: "req-a" }, { id: "req-b" }];
const validPlan = {
  schemaVersion: 1,
  rationale: "Derived from the approved requirements.",
  assumptions: [],
  openQuestions: [],
  blockingQuestions: [],
  requirements: [
    {
      id: "r_customer_order",
      category: "workflow",
      statement: "A customer can place an order.",
      sourceEvidenceIds: ["req-a"],
      acceptanceCriteria: ["A customer can submit a valid order."],
    },
    {
      id: "r_order_tracking",
      category: "feature",
      statement: "A customer can track an order.",
      sourceEvidenceIds: ["req-b"],
      acceptanceCriteria: ["The customer can view the current order status."],
    },
  ],
  tasks: [
    {
      key: "analyze_context", kind: "analysis", title: "Analyze context",
      objective: "Understand constraints", instructions: "Inspect approved inputs.",
      dependsOn: [], requirementIds: ["r_customer_order"], inputs: ["approved plan"],
      outputs: ["analysis"], acceptanceCriteria: ["All source requirements are mapped"],
      evidenceRequired: true, externalSideEffect: false,
    },
    {
      key: "build_solution", kind: "implementation", title: "Build solution",
      objective: "Implement the designed solution", instructions: "Implement only approved scope.",
      dependsOn: ["analyze_context"], requirementIds: ["r_customer_order", "r_order_tracking"], inputs: ["analysis"],
      outputs: ["implementation"], acceptanceCriteria: ["Implementation matches the specification"],
      evidenceRequired: true, externalSideEffect: false,
    },
    {
      key: "verify_solution", kind: "verification", title: "Verify solution",
      objective: "Check acceptance criteria", instructions: "Run relevant tests.",
      dependsOn: ["build_solution"], requirementIds: ["r_customer_order", "r_order_tracking"], inputs: ["implementation"],
      outputs: ["test report"], acceptanceCriteria: ["All required tests pass or failures are documented"],
      evidenceRequired: true, externalSideEffect: false,
    },
  ],
};

describe("validateFactoryTaskPlan", () => {
  it("accepts a variable task plan that covers every approved requirement", () => {
    const result = validateFactoryTaskPlan(validPlan, scope);
    expect(result.tasks).toHaveLength(3);
    expect(result.requirements).toHaveLength(2);
    expect(result.tasks[2].dependsOn).toEqual(["build_solution"]);
  });

  it("rejects plans that omit an approved requirement", () => {
    const incomplete = structuredClone(validPlan);
    incomplete.tasks[1].requirementIds = ["r_customer_order"];
    incomplete.tasks[2].requirementIds = ["r_customer_order"];
    expect(() => validateFactoryTaskPlan(incomplete, scope)).toThrow(/not covered/i);
  });

  it("rejects a decomposition that drops validated source evidence", () => {
    const incomplete = structuredClone(validPlan);
    incomplete.requirements[1].sourceEvidenceIds = ["req-a"];
    expect(() => validateFactoryTaskPlan(incomplete, scope)).toThrow(/source evidence.*not represented/i);
  });

  it("blocks fabrication when the dossier contains unresolved material decisions", () => {
    const blocked = structuredClone(validPlan);
    blocked.blockingQuestions = ["Le client veut-il un paiement en ligne ou à la livraison ?"];
    expect(() => validateFactoryTaskPlan(blocked, scope)).toThrow(/blocked_by_unresolved_material_decision/i);
  });

  it("rejects cyclic task dependencies", () => {
    const cyclic = structuredClone(validPlan);
    cyclic.tasks[0].dependsOn = ["verify_solution"];
    expect(() => validateFactoryTaskPlan(cyclic, scope)).toThrow(/cycle/i);
  });

  it("rejects references that do not exist in the approved plan", () => {
    const fabricated = structuredClone(validPlan);
    fabricated.tasks[1].requirementIds = ["r_customer_order", "invented-requirement"];
    expect(() => validateFactoryTaskPlan(fabricated, scope)).toThrow(/unknown requirement/i);
  });

  it("rejects task plans without a verification task", () => {
    const unverified = structuredClone(validPlan);
    unverified.tasks[2].kind = "implementation";
    expect(() => validateFactoryTaskPlan(unverified, scope)).toThrow(/verification task/i);
  });

  it("rejects plans that contain no implementation or integration work", () => {
    const analysisOnly = structuredClone(validPlan);
    analysisOnly.tasks[1].kind = "design";
    expect(() => validateFactoryTaskPlan(analysisOnly, scope)).toThrow(/implementation or integration/i);
  });

  it("requires verification to depend on every implementation task", () => {
    const outOfOrder = structuredClone(validPlan);
    outOfOrder.tasks[2].dependsOn = [];
    expect(() => validateFactoryTaskPlan(outOfOrder, scope)).toThrow(/prerequisites of a verification task/i);
  });

  it("persists model-authored task keys instead of a fixed task template", () => {
    const taskPlan = validateFactoryTaskPlan(validPlan, scope);
    const payload = buildFactoryJobPayload({
      outboxId: "11111111-1111-4111-8111-111111111111",
      invoiceId: "22222222-2222-4222-8222-222222222222",
      clientUserId: "33333333-3333-4333-8333-333333333333",
      projectId: "project-123",
      planVersion: 1,
      planDigest: "a".repeat(64),
      scopeDigest: "b".repeat(64),
      launchMode: "automatic",
      approvals: [
        { id: "44444444-4444-4444-8444-444444444444", kind: "client_scope", actorUserId: "33333333-3333-4333-8333-333333333333", aiProcessingConsent: true },
        { id: "55555555-5555-4555-8555-555555555555", kind: "admin_review", actorUserId: "66666666-6666-4666-8666-666666666666", aiProcessingConsent: false },
        { id: "77777777-7777-4777-8777-777777777777", kind: "execution_authorization", actorUserId: "66666666-6666-4666-8666-666666666666", aiProcessingConsent: false },
      ],
    }, taskPlan, {
      digest: "c".repeat(64),
      model: "google/gemini-2.5-flash-lite",
      createdAt: "2026-12-07T10:00:00.000Z",
    });

    expect(payload.job.status).toBe("planning");
    expect(payload.tasks.map(task => task.task_key)).toEqual([
      "analyze_context", "build_solution", "verify_solution",
    ]);
    expect(payload.job.manifest.taskPlan).toEqual(taskPlan);
    expect(payload.job.manifest.taskPlanExecutor).toBe("generic-task-executor-v1");
  });

});


  it("accepts a project-specific task graph with more than twenty tasks", () => {
    const expanded = structuredClone(validPlan);
    const implementations = Array.from({ length: 21 }, (_, index) => ({
      key: "implement_" + index,
      kind: "implementation",
      title: "Implement workflow " + index,
      objective: "Implement approved workflow " + index,
      instructions: "Implement the exact requirements assigned to this workflow.",
      dependsOn: [],
      requirementIds: ["r_customer_order", "r_order_tracking"],
      inputs: ["approved plan"],
      outputs: ["workflow_" + index],
      acceptanceCriteria: ["Workflow " + index + " satisfies its requirements"],
      evidenceRequired: true,
      externalSideEffect: false,
    }));
    expanded.tasks = [
      ...implementations,
      {
        key: "verify_all",
        kind: "verification",
        title: "Verify all workflows",
        objective: "Verify every implemented workflow",
        instructions: "Run tests for every implementation task.",
        dependsOn: implementations.map((item) => item.key),
        requirementIds: ["r_customer_order", "r_order_tracking"],
        inputs: ["all implementation outputs"],
        outputs: ["verification report"],
        acceptanceCriteria: ["All workflows pass executable tests"],
        evidenceRequired: true,
        externalSideEffect: false,
      },
    ];
    const result = validateFactoryTaskPlan(expanded, scope);
    expect(result.tasks).toHaveLength(22);
  });


describe("factory verification coverage", () => {
  it("requires acceptance evidence for every implementation task", () => {
    const weak = structuredClone(validPlan);
    weak.tasks[1].evidenceRequired = false;
    expect(() => validateFactoryTaskPlan(weak, scope)).toThrow(/implementation.*evidence/i);
  });

  it("requires verification tasks to cover every compiled requirement", () => {
    const partial = structuredClone(validPlan);
    partial.tasks[2].requirementIds = ["r_customer_order"];
    expect(() => validateFactoryTaskPlan(partial, scope)).toThrow(/verification.*cover/i);
  });
});


describe("factory implementation coverage", () => {
  it("requires every compiled requirement to be assigned to implementation or integration work", () => {
    const incomplete = structuredClone(validPlan);
    incomplete.tasks[1].requirementIds = ["r_customer_order"];
    expect(() => validateFactoryTaskPlan(incomplete, scope)).toThrow(/implementation.*cover/i);
  });
});
