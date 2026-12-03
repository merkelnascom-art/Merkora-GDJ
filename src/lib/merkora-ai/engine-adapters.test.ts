import { describe, expect, it } from "vitest";
import { beginUnderstanding } from "@/lib/merkora-core/situation-intake-engine";
import {
  createDiagnosticSession,
  createProjectUnderstanding,
  getNextDiagnosticQuestion,
  type ProjectUnderstanding,
} from "@/lib/merkora-core/project-diagnostic";
import {
  createProductDefinitionSession,
  getNextProductDefinitionQuestion,
  type ProductDefinitionSession,
} from "@/lib/merkora-core/product-definition";
import { buildSolutionProposal, type SolutionProposal } from "@/lib/merkora-core/solution-proposal";
import { buildWorkspacePlan } from "@/lib/merkora-core/screen-seven";
import { buildScreenSevenVisualModel } from "@/lib/merkora-core/screen-seven-visual";
import type { SolutionProductProfile } from "@/lib/merkora-core/solution-catalog";
import type { ManagedTariffRule } from "@/lib/merkora-core/tariff-registry";
import type { FactoryHandoffInput } from "@/lib/merkora-core/factory-handoff-orchestration";
import { executeMerkoraEngineCommand } from "./engine-adapters";

const profile: SolutionProductProfile = {
  projectName: "MerKora Test Platform",
  productTypeId: "web_platform",
  domainIds: ["finance"],
  navigationStyle: "sidebar",
  brandingMode: "to_define",
};

const tariffRules: ManagedTariffRule[] = [{
  id: "app-professional",
  name: "Application web professionnelle",
  capabilityId: "APP-002",
  domainIds: ["applications"],
  unitPriceXof: 75000,
  billingMode: "fixed",
  unitLabel: "projet",
  complexityMultipliers: { simple: 0.8, standard: 1, complex: 1.35, very_complex: 1.75 },
  status: "active",
  version: 4,
  updatedAt: "2026-12-01T00:00:00.000Z",
}];

function dossier(): ProjectUnderstanding {
  return createProjectUnderstanding(beginUnderstanding(
    "Je veux une plateforme web pour gérer les opérations et les paiements de mon activité."
  ));
}

function definition(project: ProjectUnderstanding): ProductDefinitionSession {
  return {
    id: "definition-test",
    projectId: project.projectId,
    understandingId: project.id,
    version: 2,
    answers: [{
      id: "answer-finance",
      questionId: "finance-flow",
      familyId: "functionalities",
      value: ["Suivi des paiements", "Historique des opérations"],
      status: "answered",
      createdAt: "2026-12-01T00:00:00.000Z",
      version: 1,
      question: {
        id: "finance-flow",
        familyId: "functionalities",
        prompt: "Quelles fonctions sont nécessaires ?",
        purpose: "Définir les fonctions utiles.",
        answerType: "multi_choice",
        allowDetail: false,
        evidenceIds: [],
      },
    }],
    askedQuestionIds: ["finance-flow"],
    deferredQuestionIds: [],
    status: "ready_for_review",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

function proposal(project: ProjectUnderstanding): SolutionProposal {
  return buildSolutionProposal(dossierForProposal(project), definition(dossierForProposal(project)), profile);
}

function dossierForProposal(_project: ProjectUnderstanding): ProjectUnderstanding {
  return dossier();
}

describe("MerKora AI engine adapters", () => {
  it("returns only the next adaptive diagnostic question from the diagnostic engine", () => {
    const project = dossier();
    const session = createDiagnosticSession(project);

    const result = executeMerkoraEngineCommand({
      type: "diagnostic_next_question",
      dossier: project,
      session,
    });

    expect(result).toEqual(getNextDiagnosticQuestion(project, session));
    expect(result).not.toBeNull();
  });

  it("returns the next product-definition question from the adaptive definition engine", () => {
    const project = dossier();
    const session = createProductDefinitionSession(project);

    const result = executeMerkoraEngineCommand({
      type: "definition_next_question",
      dossier: project,
      session,
    });

    expect(result).toEqual(getNextProductDefinitionQuestion(project, session));
  });

  it("builds a visual model from the solution proposal and role plan", () => {
    const project = dossier();
    const solution = buildSolutionProposal(project, definition(project), profile);
    const plan = buildWorkspacePlan(profile);

    const result = executeMerkoraEngineCommand({
      type: "visual_model",
      proposal: solution,
      plan,
      palette: "blue",
    });

    expect(result.projectName).toBe(profile.projectName);
    expect(result.sections.map((section) => section.title)).toEqual(
      expect.arrayContaining(["Suivi des paiements", "Historique des opérations"]),
    );
    expect(result.roles.every((role) => role.status === "proposed")).toBe(true);
  });

  it("creates a PCTD preview with one global project line, not a separate price for each feature", () => {
    const project = dossier();
    const solution = buildSolutionProposal(project, definition(project), profile);

    const result = executeMerkoraEngineCommand({
      type: "project_quote_preview",
      proposal: solution,
      plan: buildWorkspacePlan(profile),
      tariffRules,
      quoteId: "quote-test-001",
      onDate: "2026-12-03",
      createdAt: "2026-12-03T07:00:00.000Z",
    });

    expect(result.scope.items).toHaveLength(1);
    expect(result.scope.items[0].id).toBe("project-package");
    expect(result.evaluation.quote.lines).toHaveLength(1);
    expect(result.evaluation.quote.commercialMode).toBe("packaged_product");
    expect(result.evaluation.quote.currency).toBe("XOF");
    expect(result.evaluation.quote.totalXof).toBeGreaterThan(0);
    expect(JSON.stringify(result.evaluation.quote.lines)).not.toMatch(/Suivi des paiements|Historique des opérations/);
  });

  it("prepares factory readiness but never dispatches a job", () => {
    const ready: FactoryHandoffInput = {
      paymentConfirmed: true,
      requestLinkedToProjectOwner: true,
      planReadyAndDigestVerified: true,
      clientScopeApproved: true,
      adminReviewApproved: true,
      executionAuthorized: true,
      aiProcessingConsent: true,
      launchMode: "automatic",
      staffActionRequested: false,
      staffAuthorized: false,
      dispatchBudgetApproved: false,
    };

    const result = executeMerkoraEngineCommand({ type: "factory_readiness", input: ready });

    expect(result).toEqual({ status: "awaiting_cost_authorization", mode: "automatic" });
  });
});
