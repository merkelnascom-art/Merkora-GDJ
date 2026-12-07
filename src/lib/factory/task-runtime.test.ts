import { describe, expect, it } from "vitest";
import { planFactoryTaskExecution } from "../../../supabase/functions/_shared/factory-task-runtime";

const task = (key: string, dependsOn: string[] = [], externalSideEffect = false) => ({
  key, kind: key === "verify" ? "verification" as const : "implementation" as const,
  title: key, objective: key, instructions: key, dependsOn,
  requirementIds: ["req-1"], inputs: [], outputs: ["result"],
  acceptanceCriteria: ["result is valid"], evidenceRequired: true, externalSideEffect,
});

describe("planFactoryTaskExecution", () => {
  it("schedules only tasks whose dependencies have completed, in dependency order", () => {
    const plan = [task("implement", ["design"]), task("verify", ["implement"]), task("design")];
    const result = planFactoryTaskExecution(plan, new Map([
      ["design", "completed"], ["implement", "not_started"], ["verify", "not_started"],
    ]));
    expect(result.runnable.map((item) => item.key)).toEqual(["implement"]);
    expect(result.blocked).toEqual(["verify"]);
  });

  it("holds external side effects for explicit human approval", () => {
    const plan = [task("publish", [], true)];
    const result = planFactoryTaskExecution(plan, new Map([["publish", "not_started"]]));
    expect(result.runnable).toEqual([]);
    expect(result.awaitingApproval).toEqual(["publish"]);
  });

  it("does not rerun completed tasks or unblock dependents of failed tasks", () => {
    const plan = [task("build"), task("verify", ["build"])];
    const result = planFactoryTaskExecution(plan, new Map([
      ["build", "failed"], ["verify", "not_started"],
    ]));
    expect(result.runnable).toEqual([]);
    expect(result.blocked).toEqual(["verify"]);
  });
});


  it("plans task graphs larger than twenty without truncating ready work", () => {
    const tasks = Array.from({ length: 25 }, (_, index) => task("task_" + index));
    const states = new Map(tasks.map((item) => [item.key, "not_started" as const]));
    const result = planFactoryTaskExecution(tasks, states);
    expect(result.runnable).toHaveLength(25);
  });
