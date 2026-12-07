import type { FactoryTaskDefinition } from "./factory-task-plan.ts";

export type FactoryTaskRuntimeState =
  | "not_started"
  | "in_progress"
  | "completed"
  | "failed"
  | "blocked"
  | "ready"
  | "awaiting_approval";

export type FactoryTaskExecutionPlan = {
  runnable: FactoryTaskDefinition[];
  awaitingApproval: string[];
  blocked: string[];
};

/**
 * Selects the next safe tasks from an AI-authored dependency graph.
 * Tasks with external effects are never automatically runnable.
 */
export function planFactoryTaskExecution(
  tasks: readonly FactoryTaskDefinition[],
  states: ReadonlyMap<string, FactoryTaskRuntimeState>,
): FactoryTaskExecutionPlan {
  if (tasks.length < 1 || tasks.length > 500) {
    throw new Error("Factory task runtime requires between 1 and 500 tasks.");
  }

  const byKey = new Map<string, FactoryTaskDefinition>();
  for (const task of tasks) {
    if (byKey.has(task.key)) throw new Error(`Duplicate factory runtime task: ${task.key}.`);
    byKey.set(task.key, task);
  }

  for (const task of tasks) {
    if (!states.has(task.key)) throw new Error(`Missing runtime state for task: ${task.key}.`);
    for (const dependency of task.dependsOn) {
      if (!byKey.has(dependency)) {
        throw new Error(`Unknown runtime dependency ${dependency} in ${task.key}.`);
      }
    }
  }

  const runnable: FactoryTaskDefinition[] = [];
  const awaitingApproval: string[] = [];
  const blocked: string[] = [];

  for (const task of tasks) {
    if (states.get(task.key) !== "not_started") continue;
    const dependenciesCompleted = task.dependsOn.every(
      (dependency) => states.get(dependency) === "completed",
    );
    if (!dependenciesCompleted) {
      blocked.push(task.key);
      continue;
    }
    if (task.externalSideEffect) {
      awaitingApproval.push(task.key);
      continue;
    }
    runnable.push(task);
  }

  return { runnable, awaitingApproval, blocked };
}
