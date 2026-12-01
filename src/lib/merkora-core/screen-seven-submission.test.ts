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

const tariffRules: ManagedTariffRule[] = [{
  id: "game-lobby", name: "Salle de jeu", capabilityId: "game.lobby", domainIds: ["game"],
  unitPriceXof: 15000, billingMode: "fixed", unitLabel: "module", status: "active",
  version: 1, updatedAt: "2026-12-01T10:00:00.000Z",
}];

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
  ],
  coherenceNotes: [],
  unresolvedPoints: ["Règles de modération à préciser"],
  productProfile: profile,
  version: 3,
  updatedAt: "2026-12-01T10:00:00.000Z",
};

describe("buildScreenSevenSubmission", () => {
  it("creates a server-priced quote preview from validated components and active tariff rules", () => {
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
    expect(result.payload.pctdScopeItems).toMatchObject([
      { id: "rooms", capabilityId: "game.lobby", tariffRuleId: "game-lobby", billingTreatment: "billable", quantity: 1 },
    ]);
    expect(result.payload.pctdPreparation).toMatchObject({ status: "quote_ready_for_publication", estimatedTotalXof: 15000, estimatedTotalGdj: 60000 });
    expect(result.payload.pctdQuotePreview).toMatchObject({ status: "ready", customerCanAccept: true, totalXof: 15000, customerTotalGdj: 60000 });
    const dossier = result.payload.projectDossier as { proposal: SolutionProposal; visualModel: { family: string; heroAction: string; sections: Array<{ id: string; status: string }> } };
    expect(dossier.proposal.components.map((item) => item.status)).toEqual(["accepted", "suggested"]);
    expect(dossier.visualModel.family).toBe("gaming");
    expect(dossier.visualModel.heroAction).toMatch(/jouer|aventure/i);
    expect(dossier.visualModel.sections.find((item) => item.id === "rooms")?.status).toBe("accepted");
    expect(dossier.proposal.unresolvedPoints).toContain("Règles de modération à préciser");
    const scopeSnapshot = JSON.stringify(result.payload.pctdScopeItems);
    expect(scopeSnapshot).not.toMatch(/unitPriceXof|amountXof|FCFA|GDJ/i);
    expect(JSON.stringify(result.payload.pctdQuotePreview)).toContain("amountXof");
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
