# MerKora autonomous factory task planning

## Purpose

After a client and the authorized MerKora staff approve an exact plan version, the dispatcher asks the AI Gateway to derive a project-specific task graph from that approved plan. MerKora does not select tasks from a restaurant template or another domain-specific list.

## Model input and output

The planner receives the approved plan payload, including its validated scope, unresolved questions, contradictions, and explicit unknowns. It must return a structured task plan containing:

- a task key and task kind;
- the task objective and execution instructions;
- exact approved requirement IDs covered by the task;
- dependencies on other generated tasks;
- inputs, outputs, and acceptance criteria;
- evidence requirements and external-side-effect classification;
- assumptions and open questions that remain unresolved.

The planner is instructed not to invent requirements or convert assumptions into client decisions.

## Deterministic validation

Before persistence, the task-plan contract checks:

- supported schema version and task-count bounds;
- unique task keys;
- references only to requirement IDs in the approved plan;
- coverage of every approved requirement;
- valid dependency references and an acyclic dependency graph;
- non-empty outputs and acceptance criteria;
- at least one verification task.

Invalid or incomplete model output is rejected. No task job is created from invalid output.

## Runtime configuration

The Supabase Edge Function `gdj-factory-handoff-dispatcher` reads:

- `MERKORA_FACTORY_TASK_PLANNING_ENABLED=true` — explicit runtime switch; absent or false means no AI request is sent;
- `AI_GATEWAY_API_KEY` — required secret for Vercel AI Gateway;
- `MERKORA_FACTORY_TASK_PLANNER_MODEL` — optional model ID; defaults to `google/gemini-2.5-flash-lite`.

The task-planning request itself can incur AI Gateway charges. The existing admin budget checkbox is labeled for Vercel Sandbox, so do not enable this runtime switch until the administrator has explicitly decided that the recorded external budget also covers AI Gateway planning, or a separate planning-budget approval has been implemented. The stored budget amount is not a technical spend cap.

The key must be stored as a Supabase Test Edge Function secret. A key configured only in Vercel project environment variables is not automatically available to a Supabase Edge Function. Never put this key in client-side code, source control, task-plan payloads, or GitHub Actions logs.

## Persistence and visibility

The generated task graph and its SHA-256 digest are stored in the factory job manifest. The normalized task keys, dependencies, and execution flags are stored in `project_factory_tasks`. Administrators can inspect the generated plan in the Factory launch manager.

The dispatcher checks the separately recorded external execution budget before making an AI Gateway request. Missing budget authorization means no AI task-planning request is made.

## Execution safety boundary

Task planning and task execution are separate stages. The current worker is a legacy fixed-scaffold worker; it must not claim an AI-authored task graph. The dispatcher therefore persists the generated task graph but does not dispatch Vercel Sandbox yet. The worker also fails closed unless a future generic executor explicitly declares `taskPlanExecutor: "generic-task-executor-v1"`.

This prevents a generated task plan from being mislabeled as completed work. A generic executor must be implemented and verified before any generated task can start, before Sandbox is invoked, and before a project can be declared delivered.

AI-authored task instructions are untrusted planning data, not executable shell commands. A future executor must translate them through a constrained, allowlisted tool interface, keep secrets outside the build environment, and require a separate authorization for every external side effect.
