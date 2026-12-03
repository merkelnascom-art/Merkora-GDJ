import { describe, expect, it } from "vitest";
import { buildProjectQuoteScope } from "./project-quote-scope";
import { evaluateQuoteWithRegistry } from "./tariff-registry";
import type { SolutionProposal } from "./solution-proposal";
import { buildWorkspacePlan } from "./screen-seven";
import type { SolutionProductProfile } from "./solution-catalog";
import type { ManagedTariffRule } from "./tariff-registry";

const multipliers = { simple: 0.8, standard: 1, complex: 1.35, very_complex: 1.75 };
const profile: SolutionProductProfile = {
  projectName: "MerK PI Pay",
  productTypeId: "web_platform",
  domainIds: ["finance"],
  navigationStyle: "sidebar",
  brandingMode: "to_define",
};
const rules: ManagedTariffRule[] = [
  { id: "web-app-base", name: "Application web professionnelle", capabilityId: "APP-002", domainIds: ["applications"], unitPriceXof: 75000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
  { id: "web-app-simple", name: "Application web simple", capabilityId: "APP-001", domainIds: ["applications"], unitPriceXof: 50000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
  { id: "hst-erp-reference", name: "ERP adapté", capabilityId: "HST-APP-007", domainIds: ["applications"], unitPriceXof: 200000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 3, updatedAt: "2026-12-01T00:00:00.000Z" },
  { id: "finance-payments", name: "Suivi des paiements", capabilityId: "FIN-003", domainIds: ["finance"], unitPriceXof: 25000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
  { id: "notification-feature", name: "Notifications", capabilityId: "EVOL-NOTIF-001", domainIds: ["finance"], unitPriceXof: 1000, billingMode: "fixed", unitLabel: "module", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
];

function makeProposal(overrides: Partial<SolutionProposal> = {}): SolutionProposal {
  return {
    id: "solution-mer-kpi",
    projectId: "project-mer-kpi",
    title: "MerK PI Pay",
    description: "Un portefeuille électronique pour encaisser et suivre les paiements mobiles.",
    problem: "Les clients ont besoin de gérer leurs paiements.",
    objective: "Centraliser les paiements et les opérations financières.",
    operatingPrinciple: "Les utilisateurs alimentent leur portefeuille et règlent des opérations.",
    architectures: [],
    components: [
      { id: "notifications", title: "Notifications", description: "Informer les utilisateurs.", status: "accepted", source: "validated_definition", sourceIds: [] },
      { id: "whatsapp", title: "WhatsApp", description: "Envoyer des messages.", status: "accepted", source: "validated_definition", sourceIds: [] },
    ],
    coherenceNotes: [],
    unresolvedPoints: [],
    productProfile: profile,
    version: 1,
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("global project quote scope", () => {
  it("uses one product-type base price for an unfamiliar métier without pricing selected features", () => {
    const result = buildProjectQuoteScope({
      proposal: makeProposal(),
      plan: buildWorkspacePlan(profile),
      tariffRules: rules,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: "project-package",
      tariffRuleId: "web-app-base",
      capabilityId: "APP-002",
      commercialRole: "package",
      billingTreatment: "billable",
      quantity: 1,
    });
    expect(result.selection).toBe("product_type_fallback");
    expect(result.items[0].complexity).toBeDefined();
    expect(result.items.some((item) => /notification|whatsapp/i.test(item.label))).toBe(false);
  });

  it("uses the simple application tariff when the selected product is a web application", () => {
    const applicationProfile: SolutionProductProfile = {
      ...profile,
      productTypeId: "web_application",
      domainIds: ["digitization"],
    };
    const result = buildProjectQuoteScope({
      proposal: makeProposal({
        productProfile: applicationProfile,
        description: "Une application pour consulter et enregistrer quelques informations.",
        problem: "Centraliser quelques opérations simples.",
        objective: "Suivre les informations essentielles.",
      }),
      plan: buildWorkspacePlan(applicationProfile),
      tariffRules: rules,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      tariffRuleId: "web-app-simple",
      capabilityId: "APP-001",
      commercialRole: "package",
      billingTreatment: "billable",
    });
  });

  it("uses a more expensive matching métier tariff instead of adding it to the product base", () => {
    const erpProfile: SolutionProductProfile = { ...profile, projectName: "ERP adapté", domainIds: ["digitization"] };
    const erpRule: ManagedTariffRule = {
      id: "erp-adapted", name: "ERP adapté", capabilityId: "APP-007", domainIds: ["applications"],
      unitPriceXof: 100000, billingMode: "fixed", unitLabel: "projet",
      complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const proposal = makeProposal({
      title: "ERP adapté",
      productProfile: erpProfile,
      description: "Un ERP adapté pour coordonner les opérations d'une organisation.",
      problem: "Les processus doivent être réunis dans un ERP adapté.",
      objective: "Centraliser les opérations.",
      operatingPrinciple: "Les équipes utilisent le même système.",
    });
    const result = buildProjectQuoteScope({
      proposal,
      plan: buildWorkspacePlan(erpProfile),
      tariffRules: [...rules, erpRule],
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      tariffRuleId: "erp-adapted",
      capabilityId: "APP-007",
      commercialRole: "package",
      billingTreatment: "billable",
    });
    expect(result.selection).toBe("metier_match");
  });

  it("uses the product-type base tariff when no métier matches, and adjusts the whole project by complexity", () => {
    const simple = buildProjectQuoteScope({
      proposal: makeProposal({
        description: "Un espace web pour présenter une petite activité.",
        problem: "Présenter quelques informations.",
        objective: "Afficher les informations principales.",
        operatingPrinciple: "Les visiteurs consultent les informations.",
        components: [{ id: "pages", title: "Pages publiques", description: "Contenus.", status: "accepted", source: "validated_definition", sourceIds: [] }],
      }),
      plan: buildWorkspacePlan(profile),
      tariffRules: rules,
    });
    const complex = buildProjectQuoteScope({
      proposal: makeProposal({
        description: "Une plateforme multi-sites avec automatisations, synchronisation API, contrôle et audit.",
        problem: "Coordonner plusieurs équipes et des flux opérationnels complexes.",
        objective: "Automatiser les opérations de plusieurs établissements.",
        operatingPrinciple: "Les opérations suivent des validations et des échanges entre systèmes.",
        productProfile: { ...profile, domainIds: ["finance", "business_management", "commerce"] },
        components: Array.from({ length: 10 }, (_, index) => ({
          id: `business-process-${index}`, title: `Processus métier ${index}`, description: "Traitement opérationnel.", status: "accepted" as const, source: "validated_definition" as const, sourceIds: [],
        })),
      }),
      plan: { ...buildWorkspacePlan(profile), roles: Array.from({ length: 6 }, (_, index) => ({
        id: `role-${index}`, label: `Rôle ${index}`, scope: "operational" as const, description: "Opérations.", access: "authenticated" as const, enabled: true, permissions: [], origin: "custom" as const,
      })), events: Array.from({ length: 4 }, (_, index) => ({
        id: `event-${index}`, kind: "project_action" as const, title: `Action ${index}`, description: "Action métier.", visibleToRoleIds: [], createdAt: "2026-12-01T00:00:00.000Z",
      })) },
      tariffRules: rules,
    });

    expect(simple.items).toHaveLength(1);
    expect(complex.items).toHaveLength(1);
    expect(simple.items[0].tariffRuleId).toBe("web-app-base");
    expect(complex.items[0].tariffRuleId).toBe("web-app-base");
    expect(complex.items[0].complexity).toBe("very_complex");
    expect(simple.items[0].complexity).toBe("simple");

    const simpleQuote = evaluateQuoteWithRegistry({
      quoteId: "simple-platform",
      journey: "drt",
      commercialMode: "packaged_product",
      tariffVersion: "test-v1",
      items: simple.items,
      tariffRules: rules,
      onDate: "2026-12-01",
    });
    const complexQuote = evaluateQuoteWithRegistry({
      quoteId: "complex-platform",
      journey: "drt",
      commercialMode: "packaged_product",
      tariffVersion: "test-v1",
      items: complex.items,
      tariffRules: rules,
      onDate: "2026-12-01",
    });

    expect(simpleQuote.quote.totalXof).toBe(60000);
    expect(complexQuote.quote.totalXof).toBe(131250);
    expect(simpleQuote.quote.lines).toHaveLength(1);
    expect(complexQuote.quote.lines).toHaveLength(1);
  });

  it("does not invent a project price when neither a métier tariff nor a product-type base tariff exists", () => {
    const result = buildProjectQuoteScope({
      proposal: makeProposal(),
      plan: buildWorkspacePlan(profile),
      tariffRules: [],
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      commercialRole: "package",
      billingTreatment: "manual_review",
    });
    expect(result.items[0].tariffRuleId).toBeUndefined();
  });
  it("keeps an energy-sector project to one global line and does not add its four sector tariffs together", () => {
    const energyProfile: SolutionProductProfile = {
      projectName: "Projet énergie",
      productTypeId: "web_platform",
      domainIds: ["energie-utilities"],
      navigationStyle: "sidebar",
      brandingMode: "to_define",
    };
    const energyRules: ManagedTariffRule[] = [
      { id: "app-base", name: "Application web professionnelle", capabilityId: "APP-002", domainIds: ["applications"], unitPriceXof: 75000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
      { id: "ene-001", name: "Gestion de clientèle énergie", capabilityId: "ENE-001", domainIds: ["energie-utilities"], unitPriceXof: 40000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
      { id: "ene-002", name: "Relevés et consommation", capabilityId: "ENE-002", domainIds: ["energie-utilities"], unitPriceXof: 30000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
      { id: "ene-003", name: "Suivi des interventions techniques", capabilityId: "ENE-003", domainIds: ["energie-utilities"], unitPriceXof: 30000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
      { id: "ene-004", name: "Facturation de services", capabilityId: "ENE-004", domainIds: ["energie-utilities"], unitPriceXof: 30000, billingMode: "fixed", unitLabel: "projet", complexityMultipliers: multipliers, status: "active", version: 1, updatedAt: "2026-12-03T00:00:00.000Z" },
    ];
    const proposal = makeProposal({
      title: "Gestion de clientèle énergie",
      productProfile: energyProfile,
      description: "Gestion de clientèle énergie avec relevés, interventions techniques et facturation de services.",
      components: [
        { id: "customers", title: "Gestion des clients", description: "Dossier client.", status: "accepted", source: "validated_definition", sourceIds: [] },
        { id: "meter-readings", title: "Relevés et consommation", description: "Suivi des relevés.", status: "accepted", source: "validated_definition", sourceIds: [] },
        { id: "field-work", title: "Suivi des interventions techniques", description: "Interventions.", status: "accepted", source: "validated_definition", sourceIds: [] },
        { id: "invoices", title: "Facturation de services", description: "Factures.", status: "accepted", source: "validated_definition", sourceIds: [] },
      ],
    });
    const result = buildProjectQuoteScope({
      proposal,
      plan: buildWorkspacePlan(energyProfile),
      tariffRules: energyRules,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: "project-package",
      tariffRuleId: "app-base",
      capabilityId: "APP-002",
      quantity: 1,
      billingTreatment: "billable",
    });
    expect(result.selection).toBe("product_type_fallback");
    expect(result.items.some((item) => /ENE-00[1-4]/.test(item.capabilityId))).toBe(false);
  });

});