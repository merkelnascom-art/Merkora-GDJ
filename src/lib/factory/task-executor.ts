import type { FactoryTaskDefinition } from "../../../supabase/functions/_shared/factory-task-plan";
import {
  planFactoryTaskExecution,
  type FactoryTaskRuntimeState,
} from "../../../supabase/functions/_shared/factory-task-runtime";

export type FactoryTaskOutcome = {
  ok: boolean;
  summary: string;
  evidence: Array<{ type: string; name: string; content: string }>;
};

export type FactoryTaskRunRecord = {
  key: string;
  state: "completed" | "failed" | "awaiting_approval" | "blocked";
  attempts: number;
  summary: string;
  evidence: FactoryTaskOutcome["evidence"];
};

export type FactoryTaskExecutorOptions = {
  tasks: readonly FactoryTaskDefinition[];
  initialStates?: ReadonlyMap<string, FactoryTaskRuntimeState>;
  maxAttempts?: number;
  /** Maximum independent agents executing simultaneously. Defaults to four. */
  maxConcurrentTasks?: number;
  execute: (task: FactoryTaskDefinition, priorResults: ReadonlyMap<string, FactoryTaskOutcome>, attempt: number, previousFailure?: string) => Promise<FactoryTaskOutcome>;
  onStateChange?: (key: string, state: FactoryTaskRuntimeState, detail?: string) => Promise<void>;
};

type TaskExecutionResult = {
  task: FactoryTaskDefinition;
  outcome: FactoryTaskOutcome;
  attempts: number;
};

/**
 * Executes a validated, resumable task DAG with bounded concurrency.
 * Dependencies must complete before a task starts; external effects stay gated.
 */
export async function executeFactoryTaskGraph(
  options: FactoryTaskExecutorOptions,
): Promise<{ records: FactoryTaskRunRecord[]; finalStates: Map<string, FactoryTaskRuntimeState>; complete: boolean }> {
  const { tasks } = options;
  if (!tasks.length || tasks.length > 500) throw new Error("Invalid factory task count.");
  const maxAttempts = options.maxAttempts ?? 2;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 3) {
    throw new Error("Factory task retry limit must be between one and three.");
  }
  const maxConcurrentTasks = options.maxConcurrentTasks ?? 4;
  if (!Number.isInteger(maxConcurrentTasks) || maxConcurrentTasks < 1 || maxConcurrentTasks > 8) {
    throw new Error("Factory task concurrency must be between one and eight.");
  }

  const states = new Map<string, FactoryTaskRuntimeState>();
  for (const task of tasks) states.set(task.key, options.initialStates?.get(task.key) ?? "not_started");
  const results = new Map<string, FactoryTaskOutcome>();
  const records = new Map<string, FactoryTaskRunRecord>();

  const executeWithRetry = async (task: FactoryTaskDefinition): Promise<TaskExecutionResult> => {
    let outcome: FactoryTaskOutcome | null = null;
    let previousFailure: string | undefined;
    let attempts = 0;
    while (attempts < maxAttempts) {
      attempts += 1;
      try {
        const candidate = await options.execute(task, results, attempts, previousFailure);
        if (!candidate || typeof candidate.ok !== "boolean" || typeof candidate.summary !== "string" ||
            !Array.isArray(candidate.evidence)) throw new Error("Task executor returned an invalid result.");
        outcome = candidate;
        if (candidate.ok) break;
        previousFailure = candidate.summary;
      } catch (error) {
        outcome = {
          ok: false,
          summary: error instanceof Error ? error.message.slice(0, 1000) : "Task execution failed.",
          evidence: [],
        };
        previousFailure = outcome.summary;
      }
    }
    return {
      task,
      outcome: outcome ?? { ok: false, summary: "Task execution failed.", evidence: [] },
      attempts,
    };
  };

  // Recompute the ready frontier after every batch. A task can only enter a
  // batch when every prerequisite is already completed and persisted in state.
  while (true) {
    const plan = planFactoryTaskExecution(tasks, states);
    for (const key of plan.awaitingApproval) {
      states.set(key, "awaiting_approval");
      records.set(key, { key, state: "awaiting_approval", attempts: 0, summary: "Human approval required.", evidence: [] });
      await options.onStateChange?.(key, "awaiting_approval");
    }
    for (const key of plan.blocked) {
      const task = tasks.find((item) => item.key === key);
      if (task && task.dependsOn.some((dep) => ["failed", "blocked"].includes(states.get(dep) ?? ""))) {
        states.set(key, "blocked");
        records.set(key, { key, state: "blocked", attempts: 0, summary: "A prerequisite did not complete.", evidence: [] });
        await options.onStateChange?.(key, "blocked");
      }
    }

    const batch = plan.runnable.slice(0, maxConcurrentTasks);
    if (batch.length === 0) break;
    for (const task of batch) {
      states.set(task.key, "in_progress");
      await options.onStateChange?.(task.key, "in_progress");
    }

    const completedBatch = await Promise.all(batch.map(executeWithRetry));
    for (const { task, outcome, attempts } of completedBatch) {
      if (!outcome.ok) {
        states.set(task.key, "failed");
        records.set(task.key, { key: task.key, state: "failed", attempts, summary: outcome.summary, evidence: outcome.evidence });
        await options.onStateChange?.(task.key, "failed", outcome.summary);
        continue;
      }
      results.set(task.key, outcome);
      states.set(task.key, "completed");
      records.set(task.key, { key: task.key, state: "completed", attempts, summary: outcome.summary, evidence: outcome.evidence });
      await options.onStateChange?.(task.key, "completed", outcome.summary);
    }
  }

  for (const task of tasks) {
    if (!records.has(task.key)) {
      const state = states.get(task.key) ?? "blocked";
      records.set(task.key, {
        key: task.key,
        state: state === "awaiting_approval" ? "awaiting_approval" : "blocked",
        attempts: 0,
        summary: state === "awaiting_approval" ? "Human approval required." : "Prerequisites are not complete.",
        evidence: [],
      });
    }
  }

  const ordered = tasks.map((task) => records.get(task.key)!);
  return { records: ordered, finalStates: states, complete: ordered.every((record) => record.state === "completed") };
}
