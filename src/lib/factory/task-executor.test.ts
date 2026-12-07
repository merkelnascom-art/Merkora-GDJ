import { describe, expect, it } from "vitest";
import { executeFactoryTaskGraph } from "./task-executor";
import type { FactoryTaskDefinition } from "../../../supabase/functions/_shared/factory-task-plan";

const makeTask = (key: string, dependsOn: string[] = [], externalSideEffect = false): FactoryTaskDefinition => ({
  key, kind: key === "verify" ? "verification" : "implementation",
  title: key, objective: key, instructions: key, dependsOn,
  requirementIds: ["req-1"], inputs: [], outputs: ["result"],
  acceptanceCriteria: ["result is valid"], evidenceRequired: true, externalSideEffect,
});

describe("executeFactoryTaskGraph", () => {
  it("executes arbitrary task keys in dependency order and preserves evidence", async () => {
    const order: string[] = [];
    const result = await executeFactoryTaskGraph({
      tasks: [makeTask("implement", ["design"]), makeTask("verify", ["implement"]), makeTask("design")],
      execute: async (task) => {
        order.push(task.key);
        return { ok: true, summary: task.key + " passed", evidence: [{ type: "log", name: task.key, content: "passed" }] };
      },
    });
    expect(order).toEqual(["design", "implement", "verify"]);
    expect(result.complete).toBe(true);
    expect(result.records.map((record) => record.state)).toEqual(["completed", "completed", "completed"]);
    expect(result.records[0].evidence[0].content).toBe("passed");
  });

  it("retries failed tasks and blocks only dependent work", async () => {
    let attempts = 0;
    const independent: string[] = [];
    const result = await executeFactoryTaskGraph({
      tasks: [makeTask("build"), makeTask("verify", ["build"]), makeTask("docs")],
      maxAttempts: 2,
      execute: async (task) => {
        if (task.key === "build") {
          attempts += 1;
          return { ok: false, summary: "build failed", evidence: [] };
        }
        independent.push(task.key);
        return { ok: true, summary: "ok", evidence: [] };
      },
    });
    expect(attempts).toBe(2);
    expect(independent).toEqual(["docs"]);
    expect(result.records.find((record) => record.key === "verify")?.state).toBe("blocked");
    expect(result.complete).toBe(false);
  });

  it("does not execute external side effects without approval", async () => {
    let invoked = false;
    const result = await executeFactoryTaskGraph({
      tasks: [makeTask("publish", [], true)],
      execute: async () => {
        invoked = true;
        return { ok: true, summary: "published", evidence: [] };
      },
    });
    expect(invoked).toBe(false);
    expect(result.records[0].state).toBe("awaiting_approval");
  });
});


  it("runs independent tasks concurrently with a bounded worker pool", async () => {
    const tasks = Array.from({ length: 21 }, (_, index) => makeTask("task_" + index));
    let active = 0;
    let peak = 0;
    const result = await executeFactoryTaskGraph({
      tasks,
      maxConcurrentTasks: 3,
      execute: async (task) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        return { ok: true, summary: task.key, evidence: [] };
      },
    });
    expect(result.complete).toBe(true);
    expect(result.records).toHaveLength(21);
    expect(peak).toBe(3);
  });
