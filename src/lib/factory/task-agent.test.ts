import { describe, expect, it } from "vitest";
import { safeArtifactPath, selectTaskRequirements } from "./task-agent";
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

  it("allows project source and documentation paths only", () => {
    expect(safeArtifactPath("src/app/page.tsx")).toBe(true);
    expect(safeArtifactPath("docs/architecture.md")).toBe(true);
    expect(safeArtifactPath("package.json")).toBe(false);
    expect(safeArtifactPath("src/../.env")).toBe(false);
    expect(safeArtifactPath("src/app/../../package.json")).toBe(false);
    expect(safeArtifactPath("src/next.config.js")).toBe(false);
    expect(safeArtifactPath("src/.env.local")).toBe(false);
    expect(safeArtifactPath("docs/.env.production")).toBe(false);
  });
});
