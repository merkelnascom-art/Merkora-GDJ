import { jsonSchema, tool } from "ai";
import {
  createDiagnosticSession,
  getNextDiagnosticQuestion,
  type DiagnosticSession,
  type ProjectUnderstanding,
} from "@/lib/merkora-core/project-diagnostic";
import {
  createProductDefinitionSession,
  getNextProductDefinitionQuestion,
  type ProductDefinitionSession,
} from "@/lib/merkora-core/product-definition";
import type { SolutionProposal } from "@/lib/merkora-core/solution-proposal";
import { classifyCatalogChange, type CatalogChange, type CatalogOrderSnapshot } from "@/lib/merkora-core/catalog-order";
import {
  buildScreenSevenVisualModel,
  validateScreenSevenReadiness,
  type ScreenSevenPalette,
} from "@/lib/merkora-core/screen-seven-visual";
import type { WorkspacePlan } from "@/lib/merkora-core/screen-seven";
import {
  buildProjectQuoteScope,
} from "@/lib/merkora-core/project-quote-scope";
import {
  evaluateQuoteWithRegistry,
  type ManagedTariffRule,
} from "@/lib/merkora-core/tariff-registry";
import type { ProjectDossierContextSource, MerkoraAgentProjectContext } from "./project-context";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

function getRawArtifacts(source: ProjectDossierContextSource): UnknownRecord {
  const payload = asRecord(source.payload);
  const bundle = asRecord(payload?.merkoraProjectBundle);
  return asRecord(bundle?.artifacts) ?? {};
}

function isProjectUnderstanding(value: unknown): value is ProjectUnderstanding {
  const item = asRecord(value);
  return Boolean(
    item &&
    typeof item.id === "string" &&
    typeof item.projectId === "string" &&
    typeof item.originalDescription === "string" &&
    Array.isArray(item.items) &&
    Array.isArray(item.unresolvedQuestions),
  );
}

function isDiagnosticSession(value: unknown): value is DiagnosticSession {
  const item = asRecord(value);
  return Boolean(
    item &&
    typeof item.id === "string" &&
    typeof item.projectId === "string" &&
    Array.isArray(item.answers) &&
    Array.isArray(item.askedQuestionIds),
  );
}

function isProductDefinitionSession(value: unknown): value is ProductDefinitionSession {
  const item = asRecord(value);
  return Boolean(
    item &&
    typeof item.id === "string" &&
    typeof item.projectId === "string" &&
    Array.isArray(item.answers) &&
    Array.isArray(item.askedQuestionIds),
  );
}

function isSolutionProposal(value: unknown): value is SolutionProposal {
  const item = asRecord(value);
  return Boolean(
    item &&
    typeof item.id === "string" &&
    typeof item.projectId === "string" &&
    typeof item.title === "string" &&
    Array.isArray(item.components),
  );
}

function isWorkspacePlan(value: unknown): value is WorkspacePlan {
  const item = asRecord(value);
  return Boolean(
    item &&
    typeof item.projectName === "string" &&
    Array.isArray(item.roles) &&
    Array.isArray(item.events),
  );
}

export function getNextDiagnosticQuestionForProject(source: ProjectDossierContextSource) {
  const artifacts = getRawArtifacts(source);
  const understanding = artifacts.understanding;
  if (!isProjectUnderstanding(understanding)) return null;
  const session = isDiagnosticSession(artifacts.diagnostic)
    ? artifacts.diagnostic
    : createDiagnosticSession(understanding);
  return getNextDiagnosticQuestion(understanding, session);
}

export function getNextProductDefinitionQuestionForProject(source: ProjectDossierContextSource) {
  const artifacts = getRawArtifacts(source);
  const understanding = artifacts.understanding;
  if (!isProjectUnderstanding(understanding)) return null;
  const session = isProductDefinitionSession(artifacts.productDefinition)
    ? artifacts.productDefinition
    : createProductDefinitionSession(understanding);
  return getNextProductDefinitionQuestion(understanding, session);
}

export function buildVisualModelForProject(
  source: ProjectDossierContextSource,
  palette: ScreenSevenPalette = "blue",
) {
  const artifacts = getRawArtifacts(source);
  if (!isSolutionProposal(artifacts.solutionProposal) || !isWorkspacePlan(artifacts.workspacePlan)) {
    return { status: "not_ready" as const, model: null, issues: ["La proposition et le plan de travail ne sont pas encore enregistrés."] };
  }
  const model = buildScreenSevenVisualModel(
    artifacts.solutionProposal,
    artifacts.workspacePlan,
    palette,
  );
  const issues = validateScreenSevenReadiness(model);
  return {
    status: issues.length === 0 ? "ready" as const : "needs_review" as const,
    model,
    issues,
    persisted: false as const,
  };
}

export function previewProjectQuoteForProject(
  source: ProjectDossierContextSource,
  tariffRules: readonly ManagedTariffRule[],
  onDate: string,
) {
  const artifacts = getRawArtifacts(source);
  if (!isSolutionProposal(artifacts.solutionProposal) || !isWorkspacePlan(artifacts.workspacePlan)) {
    return { status: "not_ready" as const, scope: null, evaluation: null, published: false as const };
  }
  if (tariffRules.length === 0) {
    return { status: "needs_review" as const, scope: null, evaluation: null, published: false as const, reason: "Le catalogue tarifaire actif est indisponible." };
  }
  const scope = buildProjectQuoteScope({
    proposal: artifacts.solutionProposal,
    plan: artifacts.workspacePlan,
    tariffRules,
  });
  const tariffVersion = String(Math.max(...tariffRules.map((rule) => rule.version)));
  const evaluation = evaluateQuoteWithRegistry({
    quoteId: "preview-" + source.id + "-" + source.version,
    journey: "drt",
    commercialMode: "packaged_product",
    tariffVersion,
    items: scope.items,
    tariffRules,
    onDate,
  });
  return {
    status: evaluation.quote.status,
    scope,
    evaluation,
    published: false as const,
    customerCanAccept: false as const,
  };
}

function isCatalogOrderSnapshot(value: unknown): value is CatalogOrderSnapshot {
  const item = asRecord(value);
  return Boolean(
    item &&
    typeof item.offerId === "string" &&
    Number.isInteger(item.offerVersion) &&
    typeof item.productTypeId === "string" &&
    Array.isArray(item.domainIds) &&
    Array.isArray(item.moduleIds) &&
    Array.isArray(item.optionIds) &&
    typeof item.pricingMode === "string" &&
    typeof item.currency === "string" &&
    typeof item.acceptedAt === "string" &&
    asRecord(item.personalizationFieldsByModule),
  );
}

export function classifyCatalogueChangeForProject(
  source: ProjectDossierContextSource,
  change: CatalogChange,
) {
  const snapshot = getRawArtifacts(source).catalogOrderSnapshot;
  if (!isCatalogOrderSnapshot(snapshot)) {
    return {
      classification: "needs_review" as const,
      reason: "Aucune commande de catalogue validée n'est enregistrée dans ce dossier. La demande doit être examinée par MerKora.",
      persisted: false as const,
      requiresAdminReview: true as const,
    };
  }
  const decision = classifyCatalogChange(snapshot, change);
  return {
    ...decision,
    persisted: false as const,
    requiresAdminReview: decision.classification !== "included_personalization",
  };
}

export function getFactoryReadinessForProject(source: ProjectDossierContextSource) {
  const readiness = asRecord(getRawArtifacts(source).factoryReadiness);
  if (!readiness) {
    return {
      status: "not_prepared" as const,
      missing: ["payment_confirmation", "approved_plan", "client_scope", "admin_review", "execution_authorization", "ai_processing_consent"],
      dispatchPerformed: false as const,
    };
  }
  return {
    status: typeof readiness.status === "string" ? readiness.status : "needs_review",
    missing: Array.isArray(readiness.missing) ? readiness.missing.filter((item): item is string => typeof item === "string").slice(0, 20) : [],
    dispatchPerformed: false as const,
  };
}

const emptyObjectSchema = jsonSchema<Record<string, never>>({
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
});

export function createMerkoraProjectAgentTools(
  source: ProjectDossierContextSource,
  context: MerkoraAgentProjectContext,
  tariffRules: readonly ManagedTariffRule[],
) {
  return {
    read_project_dossier: tool({
      description: "Lire les faits vérifiés, les décisions, les questions ouvertes et les artefacts déjà enregistrés dans le dossier du projet courant. Ne jamais inventer les données absentes.",
      inputSchema: emptyObjectSchema,
      execute: async () => context,
    }),
    get_next_diagnostic_question: tool({
      description: "Obtenir la prochaine question du moteur déterministe de diagnostic. Cette opération ne modifie pas le dossier.",
      inputSchema: emptyObjectSchema,
      execute: async () => {
        const question = getNextDiagnosticQuestionForProject(source);
        return question ?? { status: "not_ready", reason: "Le diagnostic n'a pas encore de dossier de compréhension exploitable." };
      },
    }),
    get_next_product_definition_question: tool({
      description: "Obtenir la prochaine question adaptative de définition du produit. Cette opération ne modifie pas les réponses.",
      inputSchema: emptyObjectSchema,
      execute: async () => {
        const question = getNextProductDefinitionQuestionForProject(source);
        return question ?? { status: "not_ready", reason: "La définition du produit attend un dossier de compréhension." };
      },
    }),
    build_visual_model: tool({
      description: "Construire une prévisualisation structurée de la maquette depuis la proposition et le plan enregistrés. Ne génère pas d'image payante et ne sauvegarde rien.",
      inputSchema: jsonSchema<{ palette: ScreenSevenPalette }>({
        type: "object",
        properties: { palette: { type: "string", enum: ["blue", "violet", "emerald", "amber", "rose", "teal", "slate"] } },
        required: ["palette"],
        additionalProperties: false,
      }),
      execute: async ({ palette }) => buildVisualModelForProject(source, palette),
    }),
    preview_project_quote: tool({
      description: "Calculer un aperçu non publiable avec les règles tarifaires actives du PCTD. Ne publie pas le devis, ne crée aucune ligne persistée et ne débite aucun portefeuille.",
      inputSchema: emptyObjectSchema,
      execute: async () => previewProjectQuoteForProject(source, tariffRules, new Date().toISOString().slice(0, 10)),
    }),
    classify_catalogue_change: tool({
      description: "Classer une demande de modification après commande selon le périmètre exact accepté. Si aucune commande validée n'est enregistrée, retourner needs_review. Ne jamais enregistrer la demande.",
      inputSchema: jsonSchema<{ kind: "field" | "module" | "option" | "unknown"; moduleId?: string; fieldId?: string; optionId?: string; targetId?: string }>({
        type: "object",
        properties: {
          kind: { type: "string", enum: ["field", "module", "option", "unknown"] },
          moduleId: { type: "string" },
          fieldId: { type: "string" },
          optionId: { type: "string" },
          targetId: { type: "string" },
        },
        required: ["kind"],
        additionalProperties: false,
      }),
      execute: async (input) => {
        let change: CatalogChange;
        if (input.kind === "field" && input.moduleId && input.fieldId) change = { kind: "field", moduleId: input.moduleId, fieldId: input.fieldId };
        else if (input.kind === "module" && input.moduleId) change = { kind: "module", moduleId: input.moduleId };
        else if (input.kind === "option" && input.optionId) change = { kind: "option", optionId: input.optionId };
        else if (input.kind === "unknown") change = { kind: "unknown", targetId: input.targetId ?? "unknown" };
        else change = { kind: "unknown", targetId: input.targetId ?? "incomplete_change_request" };
        return classifyCatalogueChangeForProject(source, change);
      },
    }),
    check_factory_readiness: tool({
      description: "Vérifier la préparation de la Fabrique sans créer ni lancer de job. Aucun dispatch ni coût externe n'est autorisé par cet outil.",
      inputSchema: emptyObjectSchema,
      execute: async () => getFactoryReadinessForProject(source),
    }),
  };
}
