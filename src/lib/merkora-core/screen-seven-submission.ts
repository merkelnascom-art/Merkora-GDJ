import type { SolutionProposal } from "./solution-proposal";
import type { WorkspacePlan } from "./screen-seven";
import { buildScreenSevenVisualModel, validateScreenSevenReadiness, type ScreenSevenPalette } from "./screen-seven-visual";
import { buildProjectQuoteScope } from "./project-quote-scope";
import { evaluateQuoteWithRegistry, type ManagedTariffRule } from "./tariff-registry";

export type ScreenSevenPreviewDevice = "desktop" | "tablet" | "mobile";

export interface ScreenSevenSubmissionInput {
  proposal: SolutionProposal;
  plan: WorkspacePlan;
  palette: ScreenSevenPalette;
  device: ScreenSevenPreviewDevice;
  approvedAt: string;
  tariffRules: readonly ManagedTariffRule[];
}

export interface ScreenSevenSubmission {
  projectId: string;
  projectTitle: string;
  journey: "drt";
  payload: Record<string, unknown>;
}

/**
 * Creates the durable client-facing handoff snapshot.
 * The initial quote contains one global product price; selected capabilities
 * remain in the dossier and are not priced as separate initial line items.
 */
export function buildScreenSevenSubmission(input: ScreenSevenSubmissionInput): ScreenSevenSubmission {
  const { proposal, plan } = input;
  const projectId = proposal.projectId.trim();
  const projectTitle = (proposal.productProfile?.projectName || plan.projectName || proposal.title).trim();

  if (projectId.length < 3 || projectId.length > 160) {
    throw new Error("L'identifiant du projet est invalide.");
  }
  if (!projectTitle || projectTitle.length > 160) {
    throw new Error("Le nom du projet est invalide.");
  }
  if (!Number.isSafeInteger(proposal.version) || proposal.version < 1 ||
      !Number.isSafeInteger(plan.version) || plan.version < 1) {
    throw new Error("La version du dossier de conception est invalide.");
  }
  if (!Number.isFinite(Date.parse(input.approvedAt))) {
    throw new Error("La date de validation de la maquette est invalide.");
  }

  const visualModel = buildScreenSevenVisualModel(proposal, plan, input.palette);
  const readinessIssues = validateScreenSevenReadiness(visualModel);
  if (readinessIssues.length > 0) {
    throw new Error("La maquette ne peut pas être transmise : " + readinessIssues.join(" "));
  }
  const projectPricing = buildProjectQuoteScope({
    proposal,
    plan,
    tariffRules: input.tariffRules,
  });
  const pctdScopeItems = projectPricing.items;
  const unresolvedPricingItems = pctdScopeItems.filter((item) => item.billingTreatment === "manual_review");
  const tariffVersion = input.tariffRules.map((rule) => `${rule.id}@${rule.version}`).sort().join("|") || "no-active-tariffs";
  const quoteEvaluation = evaluateQuoteWithRegistry({
    quoteId: `preview-${projectId}-p${proposal.version}-w${plan.version}`,
    journey: "drt",
    commercialMode: "packaged_product",
    tariffVersion,
    items: pctdScopeItems,
    tariffRules: input.tariffRules,
    onDate: input.approvedAt.slice(0, 10),
    createdAt: input.approvedAt,
  });

  const proposalSnapshot = {
    id: proposal.id,
    projectId,
    title: proposal.title,
    description: proposal.description,
    problem: proposal.problem,
    objective: proposal.objective,
    operatingPrinciple: proposal.operatingPrinciple,
    architectures: proposal.architectures,
    components: proposal.components,
    coherenceNotes: proposal.coherenceNotes,
    unresolvedPoints: proposal.unresolvedPoints,
    productProfile: proposal.productProfile ?? null,
    domainComposition: proposal.domainComposition ?? null,
    version: proposal.version,
    updatedAt: proposal.updatedAt,
  };

  const workspaceSnapshot = {
    projectName: plan.projectName,
    productTypeId: plan.productTypeId,
    version: plan.version,
    roles: plan.roles.map((role) => ({
      id: role.id,
      label: role.label,
      scope: role.scope,
      description: role.description,
      access: role.access,
      enabled: role.enabled,
      permissions: [...role.permissions],
      origin: role.origin,
    })),
  };

  return {
    projectId,
    projectTitle,
    journey: "drt",
    payload: {
      submissionSource: "merkora_v2_screen_07",
      designApproval: {
        status: "validated",
        approvedAt: input.approvedAt,
        approvalVersion: 1,
        proposalVersion: proposal.version,
        workspaceVersion: plan.version,
        visual: { palette: input.palette, device: input.device },
      },
      projectDossier: {
        proposal: proposalSnapshot,
        workspaces: workspaceSnapshot,
        visualModel,
      },
      pctdScopeItems,
      pctdProjectPricing: {
        selection: projectPricing.selection,
        selectedTariffId: projectPricing.selectedTariffId ?? null,
        complexity: projectPricing.complexity,
        billingBasis: "one_global_project_price",
      },
      pctdQuotePreview: quoteEvaluation.quote,
      pctdTariffResolutions: quoteEvaluation.resolutions,
      pctdPreparation: {
        status: quoteEvaluation.quote.status === "ready" ? "quote_ready_for_publication" : "needs_pricing_review",
        generatedAt: input.approvedAt,
        tariffRuleCount: input.tariffRules.length,
        estimatedTotalXof: quoteEvaluation.quote.customerTotalXof,
        estimatedTotalGdj: quoteEvaluation.quote.customerTotalGdj,
        unresolvedItemIds: [...new Set([...unresolvedPricingItems.map((item) => item.id), ...quoteEvaluation.quote.reviewReasons.map((reason) => reason.itemId)])],
        note: quoteEvaluation.quote.status === "ready"
          ? "Le prix initial couvre le projet global. Les fonctions, rôles, notifications et intégrations décrivent le périmètre et ne sont pas facturés individuellement. Le montant est ajusté à la complexité du projet."
          : "Le devis reste provisoire : aucun tarif global fiable n'a pu être résolu. Les composants du dossier ne sont pas convertis en lignes facturables individuelles.",
      },
    },
  };
}
