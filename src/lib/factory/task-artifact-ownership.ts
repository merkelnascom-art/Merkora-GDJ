import type { FactoryTaskDefinition } from "../../../supabase/functions/_shared/factory-task-plan";

export type FactoryArtifactOwner = { key: string; dependsOn: readonly string[] };
export type FactoryArtifactConflict = { path: string; ownerTaskKey: string };

function dependsTransitivelyOn(
  taskKey: string,
  ancestorKey: string,
  tasks: ReadonlyMap<string, FactoryArtifactOwner>,
  visited = new Set<string>(),
): boolean {
  if (visited.has(taskKey)) return false;
  visited.add(taskKey);
  const task = tasks.get(taskKey);
  if (!task) return false;
  for (const dependency of task.dependsOn) {
    if (dependency === ancestorKey || dependsTransitivelyOn(dependency, ancestorKey, tasks, visited)) {
      return true;
    }
  }
  return false;
}

/**
 * Prevents independent parallel agents from overwriting the same generated file.
 * A downstream task may deliberately refine a file owned by one of its ancestors.
 */
export function findFactoryArtifactConflict(
  task: Pick<FactoryTaskDefinition, "key" | "dependsOn">,
  paths: readonly string[],
  tasks: ReadonlyMap<string, FactoryArtifactOwner>,
  owners: ReadonlyMap<string, string>,
): FactoryArtifactConflict | null {
  for (const path of paths) {
    const ownerTaskKey = owners.get(path);
    if (ownerTaskKey && ownerTaskKey !== task.key &&
        !dependsTransitivelyOn(task.key, ownerTaskKey, tasks)) {
      return { path, ownerTaskKey };
    }
  }
  return null;
}
