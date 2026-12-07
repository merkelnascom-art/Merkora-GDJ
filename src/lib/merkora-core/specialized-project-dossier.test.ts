import { describe, expect, it } from "vitest";
import {
  buildSpecializedProjectDossier,
  formatSpecializedProjectDossierForConversation,
} from "./specialized-project-dossier";

describe("specialized project dossier", () => {
  it("preserves explicit choices and client notes as unreviewed source evidence", () => {
    const dossier = buildSpecializedProjectDossier({
      id: "student-vision-draft",
      configuratorId: "education",
      generatedAt: "2026-11-26T12:00:00.000Z",
      answers: {
        education_model: "career_orientation",
        audience: ["students", "job_seekers"],
        assessment: ["quizzes", "riddles", "interest_tests"],
        progression: ["career_suggestions", "recommendations"],
      },
      notes: {
        assessment: "Les résultats doivent expliquer pourquoi un métier est proposé.",
      },
    });

    expect(dossier).toMatchObject({
      id: "student-vision-draft",
      status: "draft_needs_review",
      source: { journey: "catalogue_specialized_configurator", configuratorId: "education", configuratorVersion: 1 },
      createdAt: "2026-11-26T12:00:00.000Z",
      productContext: { domainIds: ["education"], candidateModuleIds: ["learner_records", "learning_schedule", "pedagogical_tracking", "quizzes_assessments", "career_orientation"] },
      commercial: { quoteCreated: false, orderCreated: false },
    });
    expect(dossier?.answers).toEqual(expect.arrayContaining([
      expect.objectContaining({ stepId: "education_model", value: "career_orientation" }),
      expect.objectContaining({ stepId: "assessment", value: ["quizzes", "riddles", "interest_tests"] }),
    ]));
    expect(dossier?.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ stepId: "assessment", kind: "explicit_selection", classification: "user_provided" }),
      expect.objectContaining({ stepId: "assessment", kind: "client_note", content: "Les résultats doivent expliquer pourquoi un métier est proposé.", classification: "user_provided" }),
    ]));
    expect(dossier?.interpretation).toEqual({ facts: [], deductions: [], hypotheses: [], humanReviewRequired: true });
  });

  it("distinguishes unanswered visible steps from questions skipped by a conditional path", () => {
    const dossier = buildSpecializedProjectDossier({
      id: "orientation-draft",
      configuratorId: "education",
      answers: {
        education_model: "career_orientation",
        audience: ["students"],
        assessment: ["quizzes"],
      },
      notes: {},
    });

    expect(dossier?.unansweredStepIds).toContain("progression");
    expect(dossier?.skippedStepIds).toContain("learning_content");
    expect(dossier?.unansweredStepIds).not.toContain("learning_content");
  });

  it("does not invent interpretations or include answers from another configurator", () => {
    const dossier = buildSpecializedProjectDossier({
      id: "shop-draft",
      configuratorId: "ecommerce",
      answers: {
        selling_model: ["digital_products"],
        catalogue: ["photos", "descriptions"],
        inventory: "automatic_stock",
        checkout: ["mobile_money"],
        fulfilment: ["digital_delivery"],
        after_sales: ["customer_support"],
        assessment: ["interest_tests"],
      },
      notes: {},
    });

    expect(dossier?.answers.map((answer) => answer.stepId)).not.toContain("assessment");
    expect(dossier?.skippedStepIds).toContain("inventory");
    expect(dossier?.interpretation.deductions).toEqual([]);
    expect(dossier?.interpretation.hypotheses).toEqual([]);
  });


  it("creates an editable DRT hand-off from explicit answers without adding conclusions", () => {
    const dossier = buildSpecializedProjectDossier({
      id: "orientation-handoff",
      configuratorId: "education",
      answers: {
        education_model: "career_orientation",
        audience: ["students"],
        assessment: ["quizzes", "interest_tests"],
        progression: ["career_suggestions"],
      },
      notes: { assessment: "Expliquer chaque recommandation." },
    });
    if (!dossier) throw new Error("Expected a valid education dossier");

    const prompt = formatSpecializedProjectDossierForConversation(dossier);
    expect(prompt).toContain("MES CHOIX EXPLICITES");
    expect(prompt).toContain("Nature du projet : career orientation");
    expect(prompt).toContain("Ma précision (assessment) : Expliquer chaque recommandation.");
    expect(prompt).toContain("sans les transformer en faits confirmés");
    expect(dossier.interpretation.deductions).toEqual([]);
    expect(dossier.interpretation.hypotheses).toEqual([]);
  });

  it("returns no dossier for an unknown configurator", () => {
    expect(buildSpecializedProjectDossier({
      id: "invalid",
      configuratorId: "unknown",
      answers: {},
      notes: {},
    })).toBeUndefined();
  });
  it("preserves a client's note even when the corresponding visible question is unanswered", () => {
    const dossier = buildSpecializedProjectDossier({
      id: "shop-incomplete-draft",
      configuratorId: "ecommerce",
      answers: { selling_model: ["physical_products"] },
      notes: { inventory: "Le stock sera suivi dans un dépôt central." },
      generatedAt: "2026-11-26T18:30:00.000Z",
    });

    expect(dossier?.unansweredStepIds).toContain("inventory");
    expect(dossier?.evidence).toContainEqual(expect.objectContaining({
      stepId: "inventory",
      kind: "client_note",
      content: "Le stock sera suivi dans un dépôt central.",
      classification: "user_provided",
      reviewStatus: "unreviewed",
    }));
  });

  it("uses a concise customer project name and rejects a long narrative as the title", () => {
    const named = buildSpecializedProjectDossier({
      id: "kipage-catalogue",
      configuratorId: "ecommerce",
      projectName: "Kipage",
      answers: { selling_model: ["physical_products"] },
      notes: {},
    });
    const narrative = buildSpecializedProjectDossier({
      id: "unnamed-catalogue",
      configuratorId: "ecommerce",
      projectName: "Je veux une plateforme complète pour gérer mes clients, mes stocks, les paiements et les livraisons.",
      answers: { selling_model: ["physical_products"] },
      notes: {},
    });

    expect(named?.title).toBe("Kipage");
    expect(narrative?.title).toBe("Commerce et vente en ligne");
  });

});