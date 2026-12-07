import { describe, expect, it, vi } from "vitest";
import { runFactoryTaskAgent, safeArtifactPath, selectTaskRequirements } from "./task-agent";
import type { FactoryTaskDefinition } from "../../../supabase/functions/_shared/factory-task-plan";

describe("factory task agent boundaries", () => {
  it("passes only the exact compiled requirements referenced by a task", () => {
    const task = { requirementIds: ["r_order", "r_tracking"] } as FactoryTaskDefinition;
    const available = [
      { id: "r_tracking", statement: "Track the order", sourceEvidenceIds: ["e2"], acceptanceCriteria: ["Status visible"] },
      { id: "r_unused", statement: "Unused", sourceEvidenceIds: ["e3"], acceptanceCriteria: ["Unused"] },
      { id: "r_order", statement: "Create the order", sourceEvidenceIds: ["e1"], acceptanceCriteria: ["Order saved"] },
    ];
    expect(selectTaskRequirements(task, available).map((item) => item.id)).toEqual(["r_order", "r_tracking"]);
  });

  it("fails closed when a task references a missing compiled requirement", () => {
    const task = { requirementIds: ["r_missing"] } as FactoryTaskDefinition;
    expect(() => selectTaskRequirements(task, [])).toThrow(/requirement_missing/i);
  });

  it("allows source, docs, and the root README needed to replace scaffold text", () => {
    expect(safeArtifactPath("src/app/page.tsx")).toBe(true);
    expect(safeArtifactPath("docs/architecture.md")).toBe(true);
    expect(safeArtifactPath("README.md")).toBe(true);
    expect(safeArtifactPath("package.json")).toBe(false);
    expect(safeArtifactPath("src/../.env")).toBe(false);
    expect(safeArtifactPath("src/app/../../package.json")).toBe(false);
    expect(safeArtifactPath("src/next.config.js")).toBe(false);
    expect(safeArtifactPath("src/.env.local")).toBe(false);
    expect(safeArtifactPath("docs/.env.production")).toBe(false);
  });
});


describe("factory implementation acceptance", () => {
  it("rejects documentation-only output for an implementation task", async () => {
    const task = {
      key: "implement_checkout", kind: "implementation", title: "Implement checkout",
      objective: "Implement the approved checkout workflow",
      instructions: "Implement the checkout workflow in application source.",
      dependsOn: [], requirementIds: ["r_checkout"], inputs: [], outputs: ["checkout source"],
      acceptanceCriteria: ["A customer can complete the approved checkout workflow"],
      evidenceRequired: true, externalSideEffect: false,
    } as FactoryTaskDefinition;
    const gatewayResponse = {
      choices: [{
        message: {
          content: JSON.stringify({
            ok: true,
            summary: "Implemented checkout",
            files: [{ path: "docs/checkout.md", content: "# Checkout" }],
            evidence: [{ type: "implementation", name: "checkout", content: "Workflow documented" }],
          }),
        },
      }],
    };
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(gatewayResponse), { status: 200 }),
    );
    try {
      await expect(runFactoryTaskAgent({
        apiKey: "test-key",
        model: "google/gemini-2.5-flash-lite",
        project: { id: "project-123" },
        approvedPlan: { includedScope: [] },
        task,
        requirements: [{
          id: "r_checkout", category: "workflow",
          statement: "A customer can complete checkout",
          sourceEvidenceIds: ["e_checkout"],
          acceptanceCriteria: ["The order is persisted"],
        }],
        priorResults: [],
        existingFiles: [],
      })).rejects.toThrow("factory_task_agent_implementation_source_missing");
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
