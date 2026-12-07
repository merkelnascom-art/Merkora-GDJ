import { describe, expect, it } from "vitest";
import { runFactoryTaskAgent, safeArtifactPath } from "./task-agent";
import type { FactoryTaskDefinition } from "../../../supabase/functions/_shared/factory-task-plan";

const task: FactoryTaskDefinition = {
  key: "implement_feature",
  kind: "implementation",
  title: "Implement feature",
  objective: "Implement the approved feature",
  instructions: "Only implement the approved scope.",
  dependsOn: [],
  requirementIds: ["req-1"],
  inputs: [],
  outputs: ["source"],
  acceptanceCriteria: ["The feature works"],
  evidenceRequired: true,
  externalSideEffect: false,
};

describe("factory task agent boundaries", () => {
  it("allows project source and documentation paths only", () => {
    expect(safeArtifactPath("src/app/page.tsx")).toBe(true);
    expect(safeArtifactPath("docs/architecture.md")).toBe(true);
    expect(safeArtifactPath("package.json")).toBe(false);
    expect(safeArtifactPath("src/../.env")).toBe(false);
    expect(safeArtifactPath("src/app/../../package.json")).toBe(false);
    expect(safeArtifactPath("src/next.config.js")).toBe(false);
  });

  it("fails closed before any network call when the gateway key is absent", async () => {
    await expect(runFactoryTaskAgent({
      apiKey: " ",
      model: "google/gemini-2.5-flash-lite",
      project: {},
      approvedPlan: {},
      task,
      priorResults: [],
      existingFiles: [],
    })).rejects.toThrow("factory_ai_gateway_key_missing");
  });
});
