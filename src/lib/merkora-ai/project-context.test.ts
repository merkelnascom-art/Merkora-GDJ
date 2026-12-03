import { describe, expect, it } from "vitest";
import { buildMerkoraProjectContext } from "./project-context";

describe("Merkora project agent context", () => {
  it("exposes only useful, versioned project facts and selected artifacts", () => {
    const context = buildMerkoraProjectContext({
      id: "project-123",
      title: "Aéro Service",
      journey: "drt",
      version: 4,
      payload: {
        originalDescription: "Je veux une plateforme pour gérer les présences et les retards.",
        messages: [
          { role: "visitor", content: "Nous avons plusieurs classes et des enseignants." },
          { role: "merkora", content: "Je retiens plusieurs classes et des enseignants." },
        ],
        merkoraProjectBundle: {
          schemaVersion: 1,
          projectId: "project-123",
          updatedAt: "2026-12-03T00:00:00.000Z",
          artifacts: {
            solutionProposal: {
              title: "Aéro Service",
              components: [{ id: "attendance", title: "Suivi des présences", status: "accepted" }],
            },
            workspacePlan: {
              roles: [{ id: "director", label: "Direction", enabled: true, permissions: ["manage_staff"] }],
            },
            visualModel: {
              productTypeLabel: "Application web",
              sections: [{ id: "dashboard", title: "Tableau de bord" }],
            },
            quotePreview: { status: "ready", totalXof: 125000 },
        catalogOrderSnapshot: { offerId: "offer-1", offerVersion: 2, moduleIds: ["customers"], personalizationFieldsByModule: { customers: ["brand_name"] } },
            catalogOrderSnapshot: { offerId: "offer-1", offerVersion: 2, productTypeId: "web_platform", domainIds: ["energie-utilities"], moduleIds: ["customers"], optionIds: [], pricingMode: "fixed", currency: "XOF", acceptedAt: "2026-12-03T00:00:00.000Z", personalizationFieldsByModule: { customers: ["brand_name"] } },
          },
        },
      },
    });

    expect(context).toMatchObject({
      projectId: "project-123",
      title: "Aéro Service",
      journey: "drt",
      version: 4,
      originalDescription: "Je veux une plateforme pour gérer les présences et les retards.",
      artifacts: {
        solutionProposal: { title: "Aéro Service", components: [{ title: "Suivi des présences" }] },
        workspacePlan: { roles: [{ label: "Direction" }] },
        visualModel: { productTypeLabel: "Application web", sections: [{ title: "Tableau de bord" }] },
        quotePreview: { status: "ready", totalXof: 125000 },
      },
    });
    expect(context.messages).toHaveLength(2);
  });

  it("redacts credential-like content and ignores unrecognized artifact fields", () => {
    const context = buildMerkoraProjectContext({
      id: "project-456",
      title: "Projet privé",
      journey: "drt",
      version: 1,
      payload: {
        originalDescription: "Mon mot de passe est password=supersecret et ma clé sk-live-123.",
        messages: [{ role: "visitor", content: "Bearer abcdefghijklmnop et api_key=topsecret" }],
        merkoraProjectBundle: {
          schemaVersion: 1,
          projectId: "project-456",
          updatedAt: "2026-12-03T00:00:00.000Z",
          artifacts: { unknownInternalBlob: { secret: "do-not-send" } },
        },
      },
    });

    const serialized = JSON.stringify(context);
    expect(serialized).not.toContain("supersecret");
    expect(serialized).not.toContain("sk-live-123");
    expect(serialized).not.toContain("abcdefghijklmnop");
    expect(serialized).not.toContain("topsecret");
    expect(serialized).not.toContain("do-not-send");
    expect(context.originalDescription).toContain("[redacted]");
  });

  it("bounds the conversation context to the most recent twelve messages", () => {
    const messages = Array.from({ length: 20 }, (_, index) => ({
      role: index % 2 === 0 ? "visitor" : "merkora",
      content: `Message ${index}`,
    }));
    const context = buildMerkoraProjectContext({
      id: "project-789",
      title: "Projet",
      journey: "drt",
      version: 1,
      payload: { originalDescription: "Description", messages },
    });

    expect(context.messages).toHaveLength(12);
    expect(context.messages[0].content).toBe("Message 8");
    expect(context.messages.at(-1)?.content).toBe("Message 19");
  });
  it("reads a specialized catalogue configuration without treating it as an accepted order", () => {
    const context = buildMerkoraProjectContext({
      id: "specialized-kipage-test",
      title: "Catalogue boutique",
      journey: "catalogue",
      version: 1,
      payload: {
        schemaVersion: 1,
        id: "specialized-kipage-test",
        title: "Catalogue boutique",
        status: "draft_needs_review",
        source: { journey: "catalogue_specialized_configurator", configuratorId: "ecommerce" },
        productContext: { domainIds: ["commerce"], candidateModuleIds: ["catalog", "payments"] },
        answers: [{ question: "Quels produits vends-tu ?", value: ["physical_products", "services"] }],
        evidence: [{ stepId: "catalogue-scope", kind: "client_note", content: "Nous voulons aussi gérer les commandes par téléphone." }],
        unansweredStepIds: ["shipping"],
        skippedStepIds: [],
        interpretation: { facts: [], deductions: [], hypotheses: [], humanReviewRequired: true },
        commercial: { quoteCreated: false, orderCreated: false },
      },
    });

    expect(context.artifacts.catalogueConfiguration).toMatchObject({
      configuratorId: "ecommerce",
      status: "draft_needs_review",
      domainIds: ["commerce"],
      candidateModuleIds: ["catalog", "payments"],
      answers: [{ question: "Quels produits vends-tu ?", value: "physical_products, services" }],
      clientNotes: [{ stepId: "catalogue-scope", content: "Nous voulons aussi gérer les commandes par téléphone." }],
      unansweredStepIds: ["shipping"],
      humanReviewRequired: true,
      quoteCreated: false,
      orderCreated: false,
    });
    expect(context.artifacts.catalogOrderSnapshot).toBeUndefined();
  });

});