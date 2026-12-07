import { describe, expect, it } from "vitest";
import { validateFactoryTaskPlan } from "../../../supabase/functions/_shared/factory-task-plan";

const scope = [{ id: "req-a" }, { id: "req-b" }];
const validPlan = {
  schemaVersion: 1,
  rationale: "Derived from the approved requirements.",
  assumptions: [],
  openQuestions: [],
  tasks: [
    {
      key: "analyze_context", kind: "analysis", title: "Analyze context",
      objective: "Understand constraints", instructions: "Inspect approved inputs.",
      dependsOn: [], requirementIds: ["req-a"], inputs: ["approved plan"],
      outputs: ["analysis"], acceptanceCriteria: ["All source requirements are mapped"],
      evidenceRequired: true, externalSideEffect: false,
    },
    {
      key: "build_solution", kind: "implementation", title: "Build solution",
      objective: "Implement the designed solution", instructions: "Implement only approved scope.",
      dependsOn: ["analyze_context"], requirementIds: ["req-a", "req-b"], inputs: ["analysis"],
      outputs: ["implementation"], acceptanceCriteria: ["Implementation matches the specification"],
      evidenceRequired: true, externalSideEffect: false,
    },
    {
      key: "verify_solution", kind: "verification", title: "Verify solution",
      objective: "Check acceptance criteria", instructions: "Run relevant tests.",
      dependsOn: ["build_solution"], requirementIds: ["req-a", "req-b"], inputs: ["implementation"],
      outputs: ["test report"], acceptanceCriteria: ["All required tests pass or failures are documented"],
      evidenceRequired: true, externalSideEffect: false,
    },
  ],
};

describe("validateFactoryTaskPlan", () => {
  it("accepts a variable task plan that covers every approved requirement", () => {
    const result = validateFactoryTaskPlan(validPlan, scope);
    expect(result.tasks).toHaveLength(3);
    expect(result.tasks[2].dependsOn).toEqual(["build_solution"]);
  });

  it("rejects plans that omit an approved requirement", () => {
    const incomplete = structuredClone(validPlan);
    incomplete.tasks[1].requirementIds = ["req-a"];
    incomplete.tasks[2].requirementIds = ["req-a"];
    expect(() => validateFactoryTaskPlan(incomplete, scope)).toThrow(/not covered/i);
  });

  it("rejects cyclic task dependencies", () => {
    const cyclic = structuredClone(validPlan);
    cyclic.tasks[0].dependsOn = ["verify_solution"];
    expect(() => validateFactoryTaskPlan(cyclic, scope)).toThrow(/cycle/i);
  });

  it("rejects references that do not exist in the approved plan", () => {
    const fabricated = structuredClone(validPlan);
    fabricated.tasks[1].requirementIds = ["req-a", "invented-requirement"];
    expect(() => validateFactoryTaskPlan(fabricated, scope)).toThrow(/unknown requirement/i);
  });

  it("rejects task plans without a verification task", () => {
    const unverified = structuredClone(validPlan);
    unverified.tasks[2].kind = "implementation";
    expect(() => validateFactoryTaskPlan(unverified, scope)).toThrow(/verification task/i);
  });
});
