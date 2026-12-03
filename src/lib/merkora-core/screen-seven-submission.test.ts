import { describe, expect, it } from "vitest";
import { buildScreenSevenSubmission } from "./screen-seven-submission";
import type { SolutionProposal } from "./solution-proposal";
import { buildWorkspacePlan } from "./screen-seven";
import type { SolutionProductProfile } from "./solution-catalog";
import type { ManagedTariffRule } from "./tariff-registry";

const profile: SolutionProductProfile = {
  projectName: "Bubble Yes",
  productTypeId: "game",
  domainIds: ["game"],
  navigationStyle: "contextual",
  brandingMode: "to_define",
};

const tariffRules: ManagedTariffRule[] = [
  {
    id: "game-lobby", name: "Salle de jeu", capabilityId: "game.lobby", domainIds: ["game"],
    unitPriceXof: 15000, billingMode: "fixed", unitLabel: "module", status: "active",
    version: 1, updatedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "custom-product-base", name: "Logiciel métier personnalisé", capabilityId: "APP-005", domainIds: ["applications"],
    unitPriceXof: 60000, billingMode: "fixed", unitLabel: "projet",
    complexityMultipliers: { simple: 0.8, standard: 1, complex: 1.35, very_complex: 1.75 },
    status: "active", version: 1, updatedAt: "2026-12-01T10:00:00.000Z",
  },
];

const proposal: SolutionProposal = {
  id: "solution-bubble",
  projectId: "project-bubble-yes",
  title: "Bubble Yes",
  description: "Un jeu numérique.",
  problem: "Besoin de divertissement.",
  objective: "Créer une expérience de jeu.",
  operatingPrinciple: "Les joueurs participent à des parties.",
  architectures: [],
  components: [
    { id: "rooms", title: "Salle de jeu", description: "Créer des parties.", status: "accepted", source: "validated_definition", sourceIds: [] },
    { id: "leaderboard", title: "Classement", description: "Comparer les scores.", status: "suggested", source: "catalog_suggestion", sourceIds: [] },
    { id: "notifications", title: "Notifications", description: "Informer les joueurs.", status: "accepted", source: "validated_definition", sourceIds: [] },
  ],
  coherenceNotes: [],
  unresolvedPoints: ["Règles de modération à préciser"],
  productProfile: profile,
  version: 3,
  updatedAt: "2026-12-01T10:00:00.000Z",
};

describe("buildScreenSevenSubmission", () => {
  it("creates one global project quote while retaining selected capabilities in the dossier", () => {
    const result = buildScreenSevenSubmission({
      proposal,
      plan: buildWorkspacePlan(profile),
      palette: "violet",
      device: "mobile",
      approvedAt: "2026-12-01T11:00:00.000Z",
      tariffRules,
    });

    expect(result.projectId).toBe("project-bubble-yes");
    expect(result.projectTitle).toBe("Bubble Yes");
    expect(result.journey).toBe("drt");
    expect(result.payload.designApproval).toMatchObject({
      status: "validated",
      proposalVersion: 3,
      visual: { palette: "violet", device: "mobile" },
    });
    expect(result.payload.pctdScopeItems).toHaveLength(1);
    expect(result.payload.pctdScopeItems).toMatchObject([
      { id: "project-package", capabilityId: "APP-005", tariffRuleId: "custom-product-base", billingTreatment: "billable", commercialRole: "package", quantity: 1, complexity: "simple" },
    ]);
    expect(result.payload.pctdProjectPricing).toMatchObject({
      selection: "product_type_fallback",
      selectedTariffId: "custom-product-base",
      complexity: "simple",
      billingBasis: "one_global_project_price",
    });
    expect(result.payload.pctdPreparation).toMatchObject({ status: "quote_ready_for_publication", estimatedTotalXof: 48000, estimatedTotalGdj: 192000 });
    expect(result.payload.pctdQuotePreview).toMatchObject({
      status: "ready", customerCanAccept: true, commercialMode: "packaged_product",
      totalXof: 48000, customerTotalGdj: 192000,
    });
    const dossier = result.payload.projectDossier as { proposal: SolutionProposal; visualModel: { family: string; heroAction: string; sections: Array<{ id: string; status: string }> } };
    expect(dossier.proposal.components.map((item) => item.status)).toEqual(["accepted", "suggested", "accepted"]);
    expect(dossier.proposal.components.find((item) => item.id === "notifications")).toBeDefined();
    expect(dossier.visualModel.family).toBe("gaming");
    expect(dossier.visualModel.heroAction).toMatch(/jouer|aventure/i);
    expect(dossier.visualModel.sections.find((item) => item.id === "rooms")?.status).toBe("accepted");
    expect(dossier.proposal.unresolvedPoints).toContain("Règles de modération à préciser");
    const scopeSnapshot = JSON.stringify(result.payload.pctdScopeItems);
    expect(scopeSnapshot).not.toMatch(/notification|whatsapp|unitPriceXof|amountXof|FCFA|GDJ/i);
    expect(JSON.stringify(result.payload.pctdQuotePreview)).toContain("amountXof");
  });

  it("refuses to validate and submit a mockup whose project name is a long free-form description", () => {
    const longName = "Je veux créer une plateforme pour gérer les clients, les paiements, les équipes, les réservations et toutes les opérations de mon entreprise.";
    const longProfile = { ...profile, projectName: longName };
    expect(() => buildScreenSevenSubmission({
      proposal: { ...proposal, title: longName, productProfile: longProfile },
      plan: buildWorkspacePlan(longProfile),
      palette: "blue",
      device: "desktop",
      approvedAt: "2026-12-01T11:00:00.000Z",
      tariffRules,
    })).toThrow(/maquette n'est pas prête|nom du projet/i);
  });

  it("rejects an invalid project identity or approval timestamp", () => {
    expect(() => buildScreenSevenSubmission({
      proposal: { ...proposal, projectId: "x" },
      plan: buildWorkspacePlan(profile),
      palette: "blue",
      device: "desktop",
      approvedAt: "2026-12-01T11:00:00.000Z",
      tariffRules,
    })).toThrow(/identifiant du projet/i);
    expect(() => buildScreenSevenSubmission({
      proposal,
      plan: buildWorkspacePlan(profile),
      palette: "blue",
      device: "desktop",
      approvedAt: "not-a-date",
      tariffRules,
    })).toThrow(/date de validation/i);
  });
});
