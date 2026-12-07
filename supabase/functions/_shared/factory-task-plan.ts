export type FactoryTaskKind =
  | "analysis"
  | "design"
  | "implementation"
  | "integration"
  | "verification"
  | "delivery"
  | "other";

export type FactoryTaskDefinition = {
  key: string;
  kind: FactoryTaskKind;
  title: string;
  objective: string;
  instructions: string;
  dependsOn: string[];
  requirementIds: string[];
  inputs: string[];
  outputs: string[];
  acceptanceCriteria: string[];
  evidenceRequired: boolean;
  externalSideEffect: boolean;
};

export type FactoryRequirementDefinition = {
  id: string;
  category: "actor" | "workflow" | "feature" | "data" | "business_rule" | "interface" | "integration" | "security" | "quality" | "constraint" | "other";
  statement: string;
  sourceEvidenceIds: string[];
  acceptanceCriteria: string[];
};

export type FactoryTaskPlan = {
  schemaVersion: 1;
  rationale: string;
  assumptions: string[];
  openQuestions: string[];
  blockingQuestions: string[];
  requirements: FactoryRequirementDefinition[];
  tasks: FactoryTaskDefinition[];
};

const TASK_KINDS = new Set<FactoryTaskKind>([
  "analysis", "design", "implementation", "integration", "verification", "delivery", "other",
]);
const TASK_KEY = /^[a-z][a-z0-9_]{2,79}$/;
const REQUIREMENT_ID = /^r_[a-z0-9_]{2,78}$/;
const REQUIREMENT_CATEGORIES = new Set([
  "actor", "workflow", "feature", "data", "business_rule", "interface",
  "integration", "security", "quality", "constraint", "other",
]);

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid factory task plan object.");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, field: string, max = 4000): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new Error(`Invalid task plan field: ${field}.`);
  }
  return value.trim();
}

function textList(value: unknown, field: string, min = 0, max = 30): string[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`Invalid task plan list: ${field}.`);
  }
  const result = value.map((item) => text(item, field, 500));
  if (new Set(result).size !== result.length) {
    throw new Error(`Duplicate entries in task plan list: ${field}.`);
  }
  return result;
}

/** Validates AI-authored tasks against the exact approved scope and dependency graph. */
export function validateFactoryTaskPlan(value: unknown, approvedScope: unknown): FactoryTaskPlan {
  const source = record(value);
  if (source.schemaVersion !== 1) throw new Error("Unsupported factory task plan schema version.");
  if (!Array.isArray(approvedScope) || approvedScope.length < 1 || approvedScope.length > 30) {
    throw new Error("Approved scope is missing or invalid.");
  }

  const scopeIds = approvedScope.map((item) => text(record(item).id, "approvedScope.id", 100));
  if (new Set(scopeIds).size !== scopeIds.length) {
    throw new Error("Approved scope contains duplicate requirement identifiers.");
  }
  const allowedEvidenceIds = new Set<string>();
  for (const item of approvedScope) {
    const sourceItem = record(item);
    if (Array.isArray(sourceItem.evidenceItems)) {
      for (const evidence of sourceItem.evidenceItems) {
        const evidenceRecord = record(evidence);
        allowedEvidenceIds.add(text(evidenceRecord.id, "approvedScope.evidenceItems.id", 100));
      }
    } else {
      allowedEvidenceIds.add(text(sourceItem.id, "approvedScope.id", 100));
    }
  }
  if (!Array.isArray(source.requirements) || source.requirements.length < 1 || source.requirements.length > 1000) {
    throw new Error("Factory decomposition must contain between 1 and 1000 atomic requirements.");
  }
  const requirements: FactoryRequirementDefinition[] = source.requirements.map((rawRequirement, index) => {
    const requirement = record(rawRequirement);
    const id = text(requirement.id, `requirements[${index}].id`, 80);
    if (!REQUIREMENT_ID.test(id)) throw new Error(`Invalid compiled requirement identifier: ${id}.`);
    if (typeof requirement.category !== "string" || !REQUIREMENT_CATEGORIES.has(requirement.category)) {
      throw new Error(`Invalid category for compiled requirement ${id}.`);
    }
    const sourceEvidenceIds = textList(requirement.sourceEvidenceIds, `${id}.sourceEvidenceIds`, 1, 200);
    for (const sourceId of sourceEvidenceIds) {
      if (!allowedEvidenceIds.has(sourceId)) throw new Error(`Unknown source evidence reference in ${id}: ${sourceId}.`);
    }
    return {
      id,
      category: requirement.category as FactoryRequirementDefinition["category"],
      statement: text(requirement.statement, `${id}.statement`, 1000),
      sourceEvidenceIds,
      acceptanceCriteria: textList(requirement.acceptanceCriteria, `${id}.acceptanceCriteria`, 1, 10),
    };
  });
  const requirementIds = requirements.map((requirement) => requirement.id);
  if (new Set(requirementIds).size !== requirementIds.length) {
    throw new Error("Compiled requirement identifiers must be unique.");
  }
  const representedEvidenceIds = new Set(requirements.flatMap((requirement) => requirement.sourceEvidenceIds));
  const missingSourceEvidence = Array.from(allowedEvidenceIds).filter((id) => !representedEvidenceIds.has(id));
  if (missingSourceEvidence.length) {
    throw new Error(`Approved source evidence not represented in decomposition: ${missingSourceEvidence.join(", ")}.`);
  }

  const blockingQuestions = textList(source.blockingQuestions, "blockingQuestions", 0, 30);
  if (blockingQuestions.length > 0) {
    throw new Error(`factory_task_plan_blocked_by_unresolved_material_decision:${blockingQuestions.join(" | ")}`);
  }
  const allowedRequirementIds = new Set(requirementIds);

  if (!Array.isArray(source.tasks) || source.tasks.length < 1 || source.tasks.length > 500) {
    throw new Error("Factory task count must be between 1 and 500.");
  }

  const tasks: FactoryTaskDefinition[] = source.tasks.map((rawTask, index) => {
    const task = record(rawTask);
    const key = text(task.key, `tasks[${index}].key`, 80);
    if (!TASK_KEY.test(key)) throw new Error(`Invalid task key: ${key}.`);
    if (typeof task.kind !== "string" || !TASK_KINDS.has(task.kind as FactoryTaskKind)) {
      throw new Error(`Invalid task kind for ${key}.`);
    }
    if (typeof task.evidenceRequired !== "boolean" || typeof task.externalSideEffect !== "boolean") {
      throw new Error(`Invalid execution controls for ${key}.`);
    }

    const requirementIds = textList(task.requirementIds, `${key}.requirementIds`, 1, 1000);
    for (const requirementId of requirementIds) {
      if (!allowedRequirementIds.has(requirementId)) {
        throw new Error(`Unknown requirement reference in ${key}: ${requirementId}.`);
      }
    }

    return {
      key,
      kind: task.kind as FactoryTaskKind,
      title: text(task.title, `${key}.title`, 160),
      objective: text(task.objective, `${key}.objective`, 1000),
      instructions: text(task.instructions, `${key}.instructions`, 4000),
      dependsOn: textList(task.dependsOn, `${key}.dependsOn`, 0, 500),
      requirementIds,
      inputs: textList(task.inputs, `${key}.inputs`, 0, 100),
      outputs: textList(task.outputs, `${key}.outputs`, 1, 100),
      acceptanceCriteria: textList(task.acceptanceCriteria, `${key}.acceptanceCriteria`, 1, 100),
      evidenceRequired: task.evidenceRequired,
      externalSideEffect: task.externalSideEffect,
    };
  });

  const byKey = new Map<string, FactoryTaskDefinition>();
  for (const task of tasks) {
    if (byKey.has(task.key)) throw new Error(`Duplicate task key: ${task.key}.`);
    byKey.set(task.key, task);
  }

  const coveredRequirements = new Set<string>();
  for (const task of tasks) {
    for (const requirementId of task.requirementIds) coveredRequirements.add(requirementId);
    for (const dependency of task.dependsOn) {
      if (dependency === task.key) throw new Error(`Task dependency cycle detected at ${task.key}.`);
      if (!byKey.has(dependency)) throw new Error(`Unknown task dependency ${dependency} in ${task.key}.`);
    }
  }
  const missingRequirements = requirementIds.filter((id) => !coveredRequirements.has(id));
  if (missingRequirements.length) {
    throw new Error(`Approved requirements not covered by generated tasks: ${missingRequirements.join(", ")}.`);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string) => {
    if (visiting.has(key)) throw new Error(`Task dependency cycle detected at ${key}.`);
    if (visited.has(key)) return;
    visiting.add(key);
    for (const dependency of byKey.get(key)?.dependsOn ?? []) visit(dependency);
    visiting.delete(key);
    visited.add(key);
  };
  for (const task of tasks) visit(task.key);

  const implementationTasks = tasks.filter((task) =>
    task.kind === "implementation" || task.kind === "integration"
  );
  if (implementationTasks.length === 0) {
    throw new Error("Generated task plan must include implementation or integration work.");
  }
  const implementedRequirementIds = new Set(implementationTasks.flatMap((task) => task.requirementIds));
  const missingImplementationRequirements = requirementIds.filter((id) => !implementedRequirementIds.has(id));
  if (missingImplementationRequirements.length > 0) {
    throw new Error(
      `Implementation tasks must cover every compiled requirement: ${missingImplementationRequirements.join(", ")}.`,
    );
  }
  if (implementationTasks.some((task) => !task.evidenceRequired)) {
    throw new Error("Every implementation and integration task must require acceptance evidence.");
  }

  const verificationTasks = tasks.filter((task) => task.kind === "verification");
  if (verificationTasks.length === 0) {
    throw new Error("Generated task plan must include at least one verification task.");
  }
  if (verificationTasks.some((task) => !task.evidenceRequired)) {
    throw new Error("Every verification task must require acceptance evidence.");
  }
  const verifiedRequirementIds = new Set(verificationTasks.flatMap((task) => task.requirementIds));
  const unverifiedRequirements = requirementIds.filter((id) => !verifiedRequirementIds.has(id));
  if (unverifiedRequirements.length > 0) {
    throw new Error(
      `Verification tasks must cover every compiled requirement: ${unverifiedRequirements.join(", ")}.`,
    );
  }

  // A verification task must be downstream of every implementation/integration
  // task it is intended to validate. Otherwise an AI plan could verify an empty
  // scaffold and implement the approved solution only afterward.
  const ancestorsOf = (key: string, ancestors = new Set<string>()): Set<string> => {
    for (const dependency of byKey.get(key)?.dependsOn ?? []) {
      if (ancestors.has(dependency)) continue;
      ancestors.add(dependency);
      ancestorsOf(dependency, ancestors);
    }
    return ancestors;
  };
  const verifiedImplementationKeys = new Set<string>();
  for (const verification of verificationTasks) {
    for (const ancestor of ancestorsOf(verification.key)) {
      if (implementationTasks.some((task) => task.key === ancestor)) {
        verifiedImplementationKeys.add(ancestor);
      }
    }
  }
  const unverifiedImplementation = implementationTasks
    .filter((task) => !verifiedImplementationKeys.has(task.key))
    .map((task) => task.key);
  if (unverifiedImplementation.length > 0) {
    throw new Error(
      `Implementation tasks must be prerequisites of a verification task: ${unverifiedImplementation.join(", ")}.`,
    );
  }

  return {
    schemaVersion: 1,
    rationale: text(source.rationale, "rationale", 2000),
    assumptions: textList(source.assumptions, "assumptions", 0, 30),
    openQuestions: textList(source.openQuestions, "openQuestions", 0, 30),
    blockingQuestions,
    requirements,
    tasks,
  };
}
