export interface ProjectDossierContextSource {
  id: string;
  title: string;
  journey: string;
  version: number;
  payload: unknown;
}

export interface MerkoraAgentProjectContext {
  projectId: string;
  title: string;
  journey: string;
  version: number;
  originalDescription: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  artifacts: {
    catalogueConfiguration?: {
      configuratorId: string;
      status: string;
      domainIds: string[];
      candidateModuleIds: string[];
      answers: Array<{ question: string; value: string }>;
      clientNotes: Array<{ stepId: string; content: string }>;
      unansweredStepIds: string[];
      skippedStepIds: string[];
      humanReviewRequired: true;
      quoteCreated: boolean;
      orderCreated: boolean;
    };
    understanding?: {
      items: Array<{ dimension: string; value: string; status: string; source: string }>;
      contradictions: Array<{ topic: string; statementA: string; statementB: string; question: string; status: string }>;
      unresolvedQuestions: string[];
    };
    productDefinition?: {
      status: string;
      answers: Array<{ question: string; value: string; status: string }>;
    };
    solutionProposal?: {
      title: string;
      description: string;
      problem: string;
      objective: string;
      components: Array<{ id: string; title: string; description: string; status: string }>;
      unresolvedPoints: string[];
    };
    workspacePlan?: {
      projectName: string;
      roles: Array<{ id: string; label: string; enabled: boolean; permissions: string[] }>;
      events: Array<{ id: string; label: string; enabled: boolean }>;
    };
    visualModel?: {
      productTypeLabel: string;
      domainLabels: string[];
      palette: string;
      sections: Array<{ id: string; title: string; description: string }>;
    };
    quotePreview?: {
      status: string;
      currency: string;
      totalXof: number | null;
      totalGdj: number | null;
      lines: Array<{ label: string; amountXof: number | null }>;
      previewOnly: true;
    };
    factoryReadiness?: {
      status: string;
      missing: string[];
      reason: string;
      dispatchPerformed: false;
    };
    catalogOrderSnapshot?: {
      offerId: string;
      offerVersion: number;
      productTypeId: string;
      domainIds: string[];
      moduleIds: string[];
      optionIds: string[];
      pricingMode: string;
      currency: string;
      acceptedAt: string;
      personalizationFieldsByModule: Record<string, string[]>;
    };
  };
}

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

function stringValue(value: unknown, max = 500): string {
  if (typeof value !== "string") return "";
  return redactSecrets(value).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function redactSecrets(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "[redacted]")
    .replace(/\b(?:password|mot[_ -]?de[_ -]?passe|api[_ -]?key|secret|token)\s*[:=]\s*[^\s,;]+/gi, "[redacted]")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[redacted]");
}

function stringList(value: unknown, maxItems = 20): string[] {
  return Array.isArray(value)
    ? value.map((item) => stringValue(item, 180)).filter(Boolean).slice(0, maxItems)
    : [];
}

function safeMessages(value: unknown): Array<{ role: "user" | "assistant"; content: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .slice(-12)
    .flatMap((entry) => {
      const item = record(entry);
      if (!item) return [];
      const role = item.role === "visitor" || item.role === "user"
        ? "user"
        : item.role === "merkora" || item.role === "assistant"
          ? "assistant"
          : null;
      const content = stringValue(item.content, 700);
      return role && content ? [{ role, content }] : [];
    });
}

function safeCatalogueConfiguration(payload: UnknownRecord): MerkoraAgentProjectContext["artifacts"]["catalogueConfiguration"] {
  const source = record(payload.source);
  const productContext = record(payload.productContext);
  const commercial = record(payload.commercial);
  if (
    source?.journey !== "catalogue_specialized_configurator" ||
    typeof source.configuratorId !== "string" ||
    !Array.isArray(payload.answers)
  ) return undefined;
  const answers = payload.answers.flatMap((entry) => {
    const answer = record(entry);
    if (!answer) return [];
    const question = stringValue(answer.question, 260);
    const rawValue = Array.isArray(answer.value)
      ? answer.value.map((item) => stringValue(item, 180)).filter(Boolean).join(", ")
      : stringValue(answer.value, 500);
    return question && rawValue ? [{ question, value: rawValue }] : [];
  }).slice(0, 40);
  return {
    configuratorId: stringValue(source.configuratorId, 100),
    status: stringValue(payload.status, 60),
    domainIds: stringList(productContext?.domainIds, 20),
    candidateModuleIds: stringList(productContext?.candidateModuleIds, 50),
    answers,
    clientNotes: Array.isArray(payload.evidence) ? payload.evidence.flatMap((entry) => {
      const evidence = record(entry);
      if (evidence?.kind !== "client_note") return [];
      const content = stringValue(evidence.content, 700);
      return content ? [{ stepId: stringValue(evidence.stepId, 100), content }] : [];
    }).slice(0, 30) : [],
    unansweredStepIds: stringList(payload.unansweredStepIds, 40),
    skippedStepIds: stringList(payload.skippedStepIds, 40),
    humanReviewRequired: true,
    quoteCreated: commercial?.quoteCreated === true,
    orderCreated: commercial?.orderCreated === true,
  };
}

function safeUnderstanding(value: unknown): MerkoraAgentProjectContext["artifacts"]["understanding"] {
  const source = record(value);
  if (!source) return undefined;
  const items = Array.isArray(source.items) ? source.items.flatMap((entry) => {
    const item = record(entry);
    if (!item) return [];
    const dimension = stringValue(item.dimension, 80);
    const text = stringValue(item.value, 500);
    if (!dimension || !text) return [];
    return [{
      dimension,
      value: text,
      status: stringValue(item.status, 40),
      source: stringValue(item.source, 40),
    }];
  }).slice(0, 40) : [];
  const contradictions = Array.isArray(source.contradictions) ? source.contradictions.flatMap((entry) => {
    const item = record(entry);
    if (!item) return [];
    return [{
      topic: stringValue(item.topic, 120),
      statementA: stringValue(item.statementA, 300),
      statementB: stringValue(item.statementB, 300),
      question: stringValue(item.question, 300),
      status: stringValue(item.status, 40),
    }];
  }).slice(0, 15) : [];
  return {
    items,
    contradictions,
    unresolvedQuestions: stringList(source.unresolvedQuestions, 20),
  };
}

function safeProductDefinition(value: unknown): MerkoraAgentProjectContext["artifacts"]["productDefinition"] {
  const source = record(value);
  if (!source) return undefined;
  const answers = Array.isArray(source.answers) ? source.answers.flatMap((entry) => {
    const answer = record(entry);
    if (!answer) return [];
    const question = record(answer.question);
    const rawValue = Array.isArray(answer.value)
      ? answer.value.map((item) => stringValue(item, 180)).filter(Boolean).join(", ")
      : stringValue(answer.value, 500);
    if (!rawValue) return [];
    return [{
      question: stringValue(question?.prompt, 240),
      value: rawValue,
      status: stringValue(answer.status, 40),
    }];
  }).slice(0, 30) : [];
  return { status: stringValue(source.status, 40), answers };
}

function safeProposal(value: unknown): MerkoraAgentProjectContext["artifacts"]["solutionProposal"] {
  const source = record(value);
  if (!source) return undefined;
  const components = Array.isArray(source.components) ? source.components.flatMap((entry) => {
    const component = record(entry);
    if (!component) return [];
    const title = stringValue(component.title, 120);
    if (!title) return [];
    return [{
      id: stringValue(component.id, 100),
      title,
      description: stringValue(component.description, 360),
      status: stringValue(component.status, 40),
    }];
  }).slice(0, 40) : [];
  return {
    title: stringValue(source.title, 100),
    description: stringValue(source.description, 700),
    problem: stringValue(source.problem, 500),
    objective: stringValue(source.objective, 500),
    components,
    unresolvedPoints: stringList(source.unresolvedPoints, 20),
  };
}

function safeWorkspacePlan(value: unknown): MerkoraAgentProjectContext["artifacts"]["workspacePlan"] {
  const source = record(value);
  if (!source) return undefined;
  const roles = Array.isArray(source.roles) ? source.roles.flatMap((entry) => {
    const role = record(entry);
    if (!role) return [];
    const label = stringValue(role.label, 100);
    if (!label) return [];
    return [{
      id: stringValue(role.id, 100),
      label,
      enabled: role.enabled === true,
      permissions: stringList(role.permissions, 30),
    }];
  }).slice(0, 30) : [];
  const events = Array.isArray(source.events) ? source.events.flatMap((entry) => {
    const event = record(entry);
    if (!event) return [];
    const label = stringValue(event.label, 120);
    return label ? [{ id: stringValue(event.id, 100), label, enabled: event.enabled === true }] : [];
  }).slice(0, 40) : [];
  return { projectName: stringValue(source.projectName, 80), roles, events };
}

function safeVisualModel(value: unknown): MerkoraAgentProjectContext["artifacts"]["visualModel"] {
  const source = record(value);
  if (!source) return undefined;
  const sections = Array.isArray(source.sections) ? source.sections.flatMap((entry) => {
    const section = record(entry);
    if (!section) return [];
    const title = stringValue(section.title, 100);
    return title ? [{
      id: stringValue(section.id, 100),
      title,
      description: stringValue(section.description, 300),
    }] : [];
  }).slice(0, 30) : [];
  return {
    productTypeLabel: stringValue(source.productTypeLabel, 100),
    domainLabels: stringList(source.domainLabels, 20),
    palette: stringValue(source.palette, 50),
    sections,
  };
}

function safeQuotePreview(value: unknown): MerkoraAgentProjectContext["artifacts"]["quotePreview"] {
  const source = record(value);
  if (!source) return undefined;
  const lines = Array.isArray(source.lines) ? source.lines.flatMap((entry) => {
    const line = record(entry);
    if (!line) return [];
    const label = stringValue(line.label ?? line.name, 120);
    if (!label) return [];
    const amount = Number(line.amountXof ?? line.totalXof ?? line.unitPriceXof);
    return [{ label, amountXof: Number.isFinite(amount) ? amount : null }];
  }).slice(0, 30) : [];
  const totalXof = Number(source.totalXof ?? source.customerTotalXof);
  const totalGdj = Number(source.totalGdj ?? source.customerTotalGdj);
  return {
    status: stringValue(source.status, 40),
    currency: "XOF",
    totalXof: Number.isFinite(totalXof) ? totalXof : null,
    totalGdj: Number.isFinite(totalGdj) ? totalGdj : null,
    lines,
    previewOnly: true,
  };
}

function safeCatalogOrderSnapshot(value: unknown): MerkoraAgentProjectContext["artifacts"]["catalogOrderSnapshot"] {
  const source = record(value);
  if (
    !source ||
    typeof source.offerId !== "string" ||
    !Number.isInteger(source.offerVersion) ||
    typeof source.productTypeId !== "string" ||
    typeof source.pricingMode !== "string" ||
    typeof source.currency !== "string" ||
    typeof source.acceptedAt !== "string"
  ) return undefined;
  const personalization = record(source.personalizationFieldsByModule) ?? {};
  const personalizationFieldsByModule = Object.fromEntries(
    Object.entries(personalization).flatMap(([moduleId, fields]) => {
      const safeFields = stringList(fields, 30);
      return safeFields.length ? [[stringValue(moduleId, 100), safeFields]] : [];
    }),
  );
  return {
    offerId: stringValue(source.offerId, 120),
    offerVersion: Number(source.offerVersion),
    productTypeId: stringValue(source.productTypeId, 100),
    domainIds: stringList(source.domainIds, 20),
    moduleIds: stringList(source.moduleIds, 50),
    optionIds: stringList(source.optionIds, 50),
    pricingMode: stringValue(source.pricingMode, 40),
    currency: stringValue(source.currency, 8),
    acceptedAt: stringValue(source.acceptedAt, 60),
    personalizationFieldsByModule,
  };
}

function safeFactoryReadiness(value: unknown): MerkoraAgentProjectContext["artifacts"]["factoryReadiness"] {
  const source = record(value);
  if (!source) return undefined;
  return {
    status: stringValue(source.status, 60),
    missing: stringList(source.missing, 20),
    reason: stringValue(source.reason, 300),
    dispatchPerformed: false,
  };
}

/** Builds a minimal, allow-listed project context for the AI agent. */
export function buildMerkoraProjectContext(source: ProjectDossierContextSource): MerkoraAgentProjectContext {
  const payload = record(source.payload) ?? {};
  const bundle = record(payload.merkoraProjectBundle);
  const artifacts = record(bundle?.artifacts) ?? {};
  const catalogueConfiguration = safeCatalogueConfiguration(payload);
  const contextArtifacts: MerkoraAgentProjectContext["artifacts"] = {};
  if (catalogueConfiguration) contextArtifacts.catalogueConfiguration = catalogueConfiguration;

  const understanding = safeUnderstanding(artifacts.understanding);
  const productDefinition = safeProductDefinition(artifacts.productDefinition);
  const solutionProposal = safeProposal(artifacts.solutionProposal);
  const workspacePlan = safeWorkspacePlan(artifacts.workspacePlan);
  const visualModel = safeVisualModel(artifacts.visualModel);
  const quotePreview = safeQuotePreview(artifacts.quotePreview);
  const factoryReadiness = safeFactoryReadiness(artifacts.factoryReadiness);
  const catalogOrderSnapshot = safeCatalogOrderSnapshot(artifacts.catalogOrderSnapshot);

  if (understanding) contextArtifacts.understanding = understanding;
  if (productDefinition) contextArtifacts.productDefinition = productDefinition;
  if (solutionProposal) contextArtifacts.solutionProposal = solutionProposal;
  if (workspacePlan) contextArtifacts.workspacePlan = workspacePlan;
  if (visualModel) contextArtifacts.visualModel = visualModel;
  if (quotePreview) contextArtifacts.quotePreview = quotePreview;
  if (factoryReadiness) contextArtifacts.factoryReadiness = factoryReadiness;
  if (catalogOrderSnapshot) contextArtifacts.catalogOrderSnapshot = catalogOrderSnapshot;

  return {
    projectId: stringValue(source.id, 160),
    title: stringValue(source.title, 160),
    journey: stringValue(source.journey, 30),
    version: Number.isSafeInteger(source.version) && source.version > 0 ? source.version : 1,
    originalDescription: stringValue(payload.originalDescription, 1800) || (catalogueConfiguration ? "Configuration Catalogue : " + stringValue(payload.title, 160) : ""),
    messages: safeMessages(payload.messages),
    artifacts: contextArtifacts,
  };
}
