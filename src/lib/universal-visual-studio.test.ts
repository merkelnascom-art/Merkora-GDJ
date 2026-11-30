import { describe, expect, it } from "vitest";
import { buildUniversalVisualStudioSpec } from "./universal-visual-studio";
import type { Project } from "./project-types";

const baseProject: Project = {
  id: "MK-VISUAL-TEST",
  title: "Projet de démonstration",
  category: "digital",
  problem: "Les utilisateurs ont besoin d'un service adapté à leur activité.",
  desiredOutcome: "Créer un espace numérique clair et simple à utiliser.",
  budget: "À définir",
  urgency: "normal",
  createdAt: "2026-12-01T00:00:00.000Z",
  status: "discovery",
  recommendations: [
    { title: "Espace personnel", description: "Chaque utilisateur retrouve ses informations.", reason: "Répondre au besoin d'un espace privé." },
    { title: "Suivi des demandes", description: "Consulter l'avancement des demandes.", reason: "Rendre le parcours transparent." },
  ],
};

describe("buildUniversalVisualStudioSpec", () => {
  it("creates a project-specific visual direction for a bakery without inventing prices or ratings", () => {
    const project = {
      ...baseProject,
      title: "Asho Sweet",
      category: "business" as const,
      problem: "Une pâtisserie veut présenter ses gâteaux, recevoir les commandes personnalisées et organiser les livraisons.",
      desiredOutcome: "Une boutique gourmande avec catalogue, commande et suivi de livraison.",
    };
    const spec = buildUniversalVisualStudioSpec(project);
    expect(spec.family).toBe("commerce");
    expect(spec.navigationStyle).toBe("topbar");
    expect(spec.primaryAction).toMatch(/commande|catalogue/i);
    expect(spec.assetBriefs.join(" ")).toMatch(/pâtisserie|gâteau|dessert/i);
    expect(JSON.stringify(spec)).not.toMatch(/4\.9|85%|12 500 FCFA/);
  });

  it("recognizes an orientation platform and proposes a learning-focused visual language", () => {
    const project = {
      ...baseProject,
      title: "Student Vision",
      problem: "Les élèves après le bac ont du mal à choisir un métier.",
      desiredOutcome: "Des tests, des quiz et des pistes de métiers expliquées.",
    };
    const spec = buildUniversalVisualStudioSpec(project);
    expect(spec.family).toBe("education");
    expect(spec.sections.map((section) => section.title).join(" ")).toMatch(/test|métier|orientation/i);
    expect(spec.visualMood).toMatch(/apprentissage|confiance|orientation/i);
  });

  it("recognizes game projects and does not render them as business dashboards", () => {
    const project = {
      ...baseProject,
      title: "Aventure des royaumes",
      category: "creative" as const,
      problem: "Créer un jeu vidéo d'aventure avec personnages, quêtes et niveaux.",
      desiredOutcome: "Un univers jouable avec progression et défis.",
    };
    const spec = buildUniversalVisualStudioSpec(project);
    expect(spec.family).toBe("gaming");
    expect(spec.navigationStyle).toBe("immersive");
    expect(spec.primaryAction).toMatch(/jouer|aventure|découvrir/i);
  });

  it("supports hybrid projects by retaining several detected families", () => {
    const project = {
      ...baseProject,
      title: "Clinique et pharmacie connectées",
      problem: "Une clinique veut gérer les rendez-vous, les dossiers patients, la pharmacie et les paiements.",
      desiredOutcome: "Un portail patient et un outil de gestion pour le personnel.",
    };
    const spec = buildUniversalVisualStudioSpec(project);
    expect(spec.family).toBe("hybrid");
    expect(spec.detectedFamilies).toEqual(expect.arrayContaining(["health", "commerce", "finance"]));
    expect(spec.sections.length).toBeGreaterThanOrEqual(3);
  });

  it("uses client recommendations as the source of visible feature sections", () => {
    const spec = buildUniversalVisualStudioSpec(baseProject);
    expect(spec.sections.map((section) => section.title)).toEqual(["Espace personnel", "Suivi des demandes"]);
  });

  it("keeps uncertainty visible instead of inventing user roles or business facts", () => {
    const sparse = { ...baseProject, recommendations: [], problem: "J'ai une idée.", desiredOutcome: "" };
    const spec = buildUniversalVisualStudioSpec(sparse);
    expect(spec.confidence).toBe("low");
    expect(spec.sections.length).toBeGreaterThan(0);
    expect(spec.dataNotice).toMatch(/à confirmer/i);
    expect(spec.roles.every((role) => role.status === "proposed")).toBe(true);
  });
});
