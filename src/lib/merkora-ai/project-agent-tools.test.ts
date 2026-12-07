import { describe, expect, it } from "vitest";
import { beginUnderstanding } from "@/lib/merkora-core/situation-intake-engine";
import { createProjectUnderstanding, createDiagnosticSession } from "@/lib/merkora-core/project-diagnostic";
import { createProductDefinitionSession } from "@/lib/merkora-core/product-definition";
import { buildSolutionProposal } from "@/lib/merkora-core/solution-proposal";
import { buildWorkspacePlan } from "@/lib/merkora-core/screen-seven";
import type { SolutionProductProfile } from "@/lib/merkora-core/solution-catalog";
import type { ManagedTariffRule } from "@/lib/merkora-core/tariff-registry";
import { buildMerkoraProjectContext } from "./project-context";
import {
  createMerkoraProjectAgentTools,
  getNextDiagnosticQuestionForProject,
  getNextProductDefinitionQuestionForProject,
  buildVisualModelForProject,
  previewProjectQuoteForProject,
  getFactoryReadinessForProject,
  classifyCatalogueChangeForProject,
} from "./project-agent-tools";

const profile: SolutionProductProfile = {
  projectName: "Projet Énergie",
  productTypeId: "web_platform",
  domainIds: ["energie-utilities"],
  navigationStyle: "sidebar",
  brandingMode: "to_define",
};

const tariffs: ManagedTariffRule[] = [{
  id: "app-base",
  name: "Application web professionnelle",
  capabilityId: "APP-002",
  domainIds: ["applications"],
  unitPriceXof: 75000,
  billingMode: "fixed",
  unitLabel: "projet",
  complexityMultipliers: { simple: 0.8, standard: 1, complex: 1.35, very_complex: 1.75 },
  status: "active",
  version: 3,
  updatedAt: "2026-12-03T00:00:00.000Z",
}];

function source() {
  const session = beginUnderstanding("Je veux une plateforme web pour gérer mon activité et les paiements.");
  const understanding = createProjectUnderstanding(session);
  const definition = createProductDefinitionSession(understanding);
  const proposal = buildSolutionProposal(understanding, definition, profile);
  const plan = buildWorkspacePlan(profile);
  return {
    id: session.id,
    title: "Projet Énergie",
    journey: "drt",
    version: 2,
    payload: {
      ...session,
      merkoraProjectBundle: {
        schemaVersion: 1,
        projectId: session.id,
        updatedAt: "2026-12-03T00:00:00.000Z",
        artifacts: { understanding, diagnostic: createDiagnosticSession(understanding), productDefinition: definition, solutionProposal: proposal, productProfile: profile, workspacePlan: plan },
      },
    },
  };
}

describe("MerKora project agent tools", () => {
  it("returns the next diagnostic question from the deterministic diagnostic engine", () => {
    const dossier = source();
    const result = getNextDiagnosticQuestionForProject(dossier);
    expect(result).not.toBeNull();
    expect(result).toMatchObject({ id: expect.any(String), prompt: expect.any(String) });
  });

  it("returns the next product-definition question from the deterministic definition engine", () => {
    const result = getNextProductDefinitionQuestionForProject(source());
    expect(result).not.toBeNull();
    expect(result).toMatchObject({ id: expect.any(String), prompt: expect.any(String) });
  });

  it("builds a visual model only from a saved proposal and workspace plan", () => {
    const result = buildVisualModelForProject(source(), "teal");
    expect(result.status).toBe("ready");
    expect(result.model?.palette).toBe("teal");
    expect(result.model?.projectName).toBe("Projet Énergie");
    expect(buildVisualModelForProject({ ...source(), payload: {} }, "teal").status).toBe("not_ready");
  });

  it("previews one PCTD project package and never adds one line per feature", () => {
    const result = previewProjectQuoteForProject(source(), tariffs, "2026-12-03");
    expect(result.status).toBe("ready");
    expect(result.scope?.items).toHaveLength(1);
    expect(result.scope?.items[0].id).toBe("project-package");
    expect(result.evaluation?.quote.lines).toHaveLength(1);
    expect(result.evaluation?.quote.currency).toBe("XOF");
  });

  it("reports missing tariff evidence and keeps factory readiness non-dispatching", () => {
    expect(previewProjectQuoteForProject(source(), [], "2026-12-03").status).toBe("needs_review");
    expect(getFactoryReadinessForProject(source())).toMatchObject({
      status: "not_prepared",
      dispatchPerformed: false,
    });
  });

  it("exposes read-only tools with no mutation or dispatch capability", () => {
    const context = buildMerkoraProjectContext(source());
    const tools = createMerkoraProjectAgentTools(source(), context, tariffs);
    expect(Object.keys(tools)).toEqual(expect.arrayContaining([
      "read_project_dossier",
      "get_next_diagnostic_question",
      "get_next_product_definition_question",
      "build_visual_model",
      "preview_project_quote",
      "check_factory_readiness",
      "classify_catalogue_change",
    ]));
    expect(Object.keys(tools)).not.toEqual(expect.arrayContaining(["publish_quote", "dispatch_factory_job", "charge_wallet"]));
  });
  it("classifies catalogue modifications against a frozen accepted order", () => {
    const dossier = source();
    const payload = dossier.payload as Record<string, unknown>;
    const bundle = payload.merkoraProjectBundle as Record<string, unknown>;
    const artifacts = bundle.artifacts as Record<string, unknown>;
    artifacts.catalogOrderSnapshot = {
      offerId: "energy-starter",
      offerVersion: 2,
      productTypeId: "web_platform",
      domainIds: ["energie-utilities"],
      moduleIds: ["customer_management"],
      optionIds: ["custom_domain"],
      pricingMode: "fixed",
      currency: "XOF",
      acceptedAt: "2026-12-03T00:00:00.000Z",
      personalizationFieldsByModule: { customer_management: ["brand_name"] },
    };

    expect(classifyCatalogueChangeForProject(dossier, {
      kind: "field",
      moduleId: "customer_management",
      fieldId: "brand_name",
    })).toMatchObject({ classification: "included_personalization", persisted: false });

    expect(classifyCatalogueChangeForProject(dossier, {
      kind: "module",
      moduleId: "meter_readings",
    })).toMatchObject({ classification: "scope_change", persisted: false });

    expect(classifyCatalogueChangeForProject({ ...dossier, payload: {} }, {
      kind: "unknown",
      targetId: "missing",
    })).toMatchObject({ classification: "needs_review", persisted: false });
  });

});