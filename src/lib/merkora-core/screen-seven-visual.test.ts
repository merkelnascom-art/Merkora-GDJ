import { describe, expect, it } from "vitest";
import { buildScreenSevenVisualModel, validateScreenSevenReadiness, type ScreenSevenPalette } from "./screen-seven-visual";
import { buildWorkspacePlan } from "./screen-seven";
import type { SolutionProposal } from "./solution-proposal";
import type { SolutionProductProfile } from "./solution-catalog";

function makeProposal(profile: SolutionProductProfile, components: SolutionProposal["components"] = []): SolutionProposal {
  return {
    id: "solution-test",
    projectId: "project-test",
    title: profile.projectName,
    description: "Une proposition adaptée au besoin exprimé.",
    problem: "Un problème décrit par le client.",
    objective: "Un résultat attendu par le client.",
    operatingPrinciple: "Fonctionnement à confirmer.",
    architectures: [],
    components,
    coherenceNotes: [],
    unresolvedPoints: [],
    productProfile: profile,
    version: 1,
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

const ecommerceProfile: SolutionProductProfile = {
  projectName: "Asho Sweet",
  productTypeId: "ecommerce",
  domainIds: ["commerce"],
  navigationStyle: "topbar",
  brandingMode: "create_logo",
};

describe("buildScreenSevenVisualModel", () => {
  it("creates a store-specific visual direction and product navigation for an ecommerce project", () => {
    const proposal = makeProposal(ecommerceProfile, [
      { id: "catalogue", title: "Catalogue de gâteaux", description: "Photos et détails des créations.", status: "accepted", source: "validated_definition", sourceIds: [] },
      { id: "delivery", title: "Suivi des livraisons", description: "Suivre les commandes.", status: "suggested", source: "catalog_suggestion", sourceIds: [] },
      { id: "custom-rules", title: "Règles personnalisées", description: "Règles révisées par le client.", status: "modified", source: "validated_definition", sourceIds: [] },
    ]);
    const model = buildScreenSevenVisualModel(proposal, buildWorkspacePlan(ecommerceProfile), "rose");
    expect(model.productTypeLabel).toMatch(/boutique/i);
    expect(model.navigationStyle).toBe("topbar");
    expect(model.sections.find((item) => item.id === "catalogue")?.status).toBe("accepted");
    expect(model.sections.find((item) => item.id === "delivery")?.status).toBe("proposed");
    expect(model.sections.find((item) => item.id === "custom-rules")?.status).toBe("modified");
    expect(model.assetBriefs.join(" ")).toMatch(/produit|pâtisserie|gâteau/i);
  });

  it("creates an orientation-focused design for an education platform", () => {
    const profile: SolutionProductProfile = { ...ecommerceProfile, projectName: "Student Vision", productTypeId: "web_platform", domainIds: ["education"], navigationStyle: "sidebar", brandingMode: "to_define" };
    const proposal = makeProposal(profile, [
      { id: "tests", title: "Tests d'orientation", description: "Quiz et résultats.", status: "accepted", source: "validated_definition", sourceIds: [] },
    ]);
    const model = buildScreenSevenVisualModel(proposal, buildWorkspacePlan(profile), "blue");
    expect(model.domainLabels).toContain("Éducation et formation");
    expect(model.heroAction).toMatch(/parcours|découvrir/i);
    expect(model.visualMood).toMatch(/pédagogique|apprentissage/i);
  });

  it("creates an immersive direction for a game rather than a generic admin panel", () => {
    const profile: SolutionProductProfile = { ...ecommerceProfile, projectName: "Jeu Aventure", productTypeId: "game", domainIds: ["game"], navigationStyle: "contextual", brandingMode: "create_logo" };
    const model = buildScreenSevenVisualModel(makeProposal(profile), buildWorkspacePlan(profile), "violet");
    expect(model.family).toBe("gaming");
    expect(model.navigationStyle).toBe("contextual");
    expect(model.heroAction).toMatch(/jouer|aventure/i);
    expect(model.visualMood).toMatch(/immersif|univers/i);
  });

  it("combines hybrid domains and their modules without losing the chosen product type", () => {
    const profile: SolutionProductProfile = { ...ecommerceProfile, projectName: "Clinique connectée", productTypeId: "web_platform", domainIds: ["health", "finance", "reservation"], navigationStyle: "sidebar", brandingMode: "existing_logo" };
    const proposal = makeProposal(profile);
    const model = buildScreenSevenVisualModel(proposal, buildWorkspacePlan(profile), "blue");
    expect(model.family).toBe("hybrid");
    expect(model.domainLabels).toHaveLength(3);
    expect(model.sections.map((item) => item.id)).toEqual(expect.arrayContaining(["care_appointments", "care_records", "cashflow_tracking", "reservation_slots"]));
  });

  it("does not invent commercial figures, reviews or client-confirmed roles", () => {
    const model = buildScreenSevenVisualModel(makeProposal(ecommerceProfile), buildWorkspacePlan(ecommerceProfile), "blue");
    expect(JSON.stringify(model)).not.toMatch(/4\.9|85%|12 500 FCFA|avis clients fictifs/i);
    expect(model.roles.every((role) => role.status === "proposed")).toBe(true);
  });


  it("builds an original visual brief for an unlisted project without forcing it into a catalog family", () => {
    const profile: SolutionProductProfile = { ...ecommerceProfile, projectName: "Observatoire orbital", productTypeId: "web_platform", domainIds: [], navigationStyle: "sidebar", brandingMode: "to_define" };
    const proposal = makeProposal(profile, [
      { id: "mission-control", title: "Centre de contrôle des missions", description: "Suivre les trajectoires et les fenêtres de lancement.", status: "accepted", source: "validated_definition", sourceIds: [] },
      { id: "star-map", title: "Cartographie céleste interactive", description: "Explorer les objets célestes et leurs données.", status: "suggested", source: "knowledge_suggestion", sourceIds: [] },
    ]);
    const model = buildScreenSevenVisualModel(proposal, buildWorkspacePlan(profile), "slate");
    expect(model.family).toBe("general");
    expect(model.visualMood).toMatch(/Observatoire orbital|trajectoires|céleste/i);
    expect(model.visualPrompt).toMatch(/Observatoire orbital/);
    expect(model.projectContext).toMatch(/cartographie céleste/i);
    expect(model.assetBriefs.join(" ")).toMatch(/Observatoire orbital|céleste|trajectoires/i);
    expect(model.sections.map((section) => section.title)).toEqual(expect.arrayContaining(["Centre de contrôle des missions", "Cartographie céleste interactive"]));
  });

  it("supports a fully custom product type with no predefined business domain", () => {
    const profile: SolutionProductProfile = { ...ecommerceProfile, projectName: "Atlas des mémoires sonores", productTypeId: "custom_product", domainIds: [], navigationStyle: "contextual", brandingMode: "to_define" };
    const proposal = makeProposal(profile, [
      { id: "sound-map", title: "Carte interactive des archives sonores", description: "Explorer des sons par lieu, époque et ambiance.", status: "accepted", source: "validated_definition", sourceIds: [] },
      { id: "audio-stories", title: "Récits audio géolocalisés", description: "Écouter les récits associés à un lieu.", status: "suggested", source: "knowledge_suggestion", sourceIds: [] },
    ]);
    const model = buildScreenSevenVisualModel(proposal, buildWorkspacePlan(profile), "teal");
    expect(model.productTypeLabel).toMatch(/personnalisé/i);
    expect(model.family).toBe("general");
    expect(model.sections.map((item) => item.title)).toEqual(expect.arrayContaining(["Carte interactive des archives sonores", "Récits audio géolocalisés"]));
    expect(model.visualPrompt).toMatch(/Atlas des mémoires sonores/);
  });

  it("never turns long free-form client text into mockup navigation labels or hero copy", () => {
    const longBrief = "Je veux créer une plateforme pour gérer toute mon activité avec les clients, les employés, les paiements, les notifications, les réservations et plusieurs autres fonctionnalités qui seront précisées plus tard.";
    const profile: SolutionProductProfile = { ...ecommerceProfile, projectName: "Projet personnalisé", productTypeId: "web_platform", domainIds: ["commerce"], navigationStyle: "sidebar", brandingMode: "to_define" };
    const proposal = makeProposal(profile, [
      { id: "raw-free-text", title: longBrief, description: longBrief, status: "accepted", source: "validated_definition", sourceIds: [] },
      { id: "orders", title: "Suivi des commandes", description: "Consulter et mettre à jour les commandes des clients.", status: "accepted", source: "validated_definition", sourceIds: [] },
    ]);
    proposal.description = longBrief;
    proposal.objective = longBrief;
    const model = buildScreenSevenVisualModel(proposal, buildWorkspacePlan(profile), "blue");

    expect(model.sections.map((section) => section.title)).not.toContain(longBrief);
    expect(model.sections.map((section) => section.title)).toContain("Suivi des commandes");
    expect(model.sections.every((section) => section.title.length <= 48)).toBe(true);
    expect(model.sections.length).toBeLessThanOrEqual(10);
    expect(model.heroDescription).not.toBe(longBrief);
    expect(model.heroDescription.length).toBeLessThanOrEqual(180);
    expect(model.projectContext).toContain("notifications");
  });

  it("does not display a long project description as the mockup identity or visual prompt", () => {
    const longName = "Je veux créer une plateforme pour gérer les clients, les paiements, les équipes, les réservations et toutes les opérations de mon entreprise.";
    const profile = { ...ecommerceProfile, projectName: longName };
    const model = buildScreenSevenVisualModel(makeProposal(profile), buildWorkspacePlan(profile), "blue");

    expect(model.projectName).toBe("Projet personnalisé");
    expect(model.visualPrompt).not.toContain(longName);
    expect(validateScreenSevenReadiness(model)).toContain("Le nom du projet doit être un intitulé court (80 caractères maximum).");
  });

  it("blocks a mockup from being marked ready when the project identity or preview structure is invalid", () => {
    const valid = buildScreenSevenVisualModel(makeProposal(ecommerceProfile), buildWorkspacePlan(ecommerceProfile), "blue");
    expect(validateScreenSevenReadiness(valid)).toEqual([]);

    expect(validateScreenSevenReadiness({
      ...valid,
      projectName: "Projet client avec un titre tellement long qu'il ressemble à une description entière au lieu d'un vrai nom de projet",
    })).toContain("Le nom du projet doit être un intitulé court (80 caractères maximum).");
    expect(validateScreenSevenReadiness({ ...valid, sections: [] })).toContain("Aucun écran ou espace exploitable n'a été préparé pour la maquette.");
  });

  it("accepts every supported visual palette", () => {
    const palettes: ScreenSevenPalette[] = ["blue", "violet", "emerald", "amber", "rose", "teal", "slate"];
    for (const palette of palettes) {
      expect(buildScreenSevenVisualModel(makeProposal(ecommerceProfile), buildWorkspacePlan(ecommerceProfile), palette).palette).toBe(palette);
    }
  });
});
