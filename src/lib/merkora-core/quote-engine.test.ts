import { describe, expect, it } from "vitest";
import { buildAutomaticQuote, xofToGdj, type QuoteScopeItem, type QuoteTariffRule } from "./quote-engine";

const rule: QuoteTariffRule = {
  id: "module-learners",
  domainIds: ["education"],
  moduleIds: ["learner_management"],
  unitPriceXof: 10000,
  complexityMultipliers: { simple: 0.8, standard: 1, complex: 1.5, very_complex: 2 },
};

function item(overrides: Partial<QuoteScopeItem> = {}): QuoteScopeItem {
  return {
    id: "learners",
    billingKey: "education:learner-management",
    label: "Gestion des apprenants",
    domainId: "education",
    capabilityId: "learner-management",
    moduleId: "learner_management",
    billingTreatment: "billable",
    commercialRole: "module",
    tariffRuleId: "module-learners",
    quantity: 2,
    complexity: "standard",
    ...overrides,
  };
}

describe("PCTD automatic quote engine", () => {
  it("calculates a project-specific amount from the configured tariff rule", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-1",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item()],
      tariffRules: [rule],
      createdAt: "2026-11-27T10:00:00.000Z",
    });

    expect(quote.status).toBe("ready");
    expect(quote.customerCanAccept).toBe(true);
    expect(quote.totalXof).toBe(20000);
    expect(quote.totalGdj).toBe(80000);
    expect(quote.lines[0]).toMatchObject({ amountXof: 20000, status: "priced" });
  });

  it("does not publish a zero-total project quote when every selected feature is included", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-2",
      journey: "catalogue",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item({ billingTreatment: "included" })],
      tariffRules: [],
    });

    expect(quote.totalXof).toBe(0);
    expect(quote.lines[0]).toMatchObject({ amountXof: 0, status: "included" });
    expect(quote.status).toBe("provisional");
    expect(quote.customerCanAccept).toBe(false);
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "__quote__", code: "missing_primary_line" }),
    ]);
  });

  it("does not accept a project quote whose only billable service is priced at zero", () => {
    const zeroRule = { ...rule, unitPriceXof: 0 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-zero-tariff",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item()],
      tariffRules: [zeroRule],
    });

    expect(quote.totalXof).toBe(0);
    expect(quote.status).toBe("provisional");
    expect(quote.customerCanAccept).toBe(false);
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "__quote__", code: "missing_primary_line" }),
    ]);
  });

  it("uses the configured complexity multiplier for the actual scope", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-3",
      journey: "idp",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item({ quantity: 1, complexity: "complex" })],
      tariffRules: [rule],
    });

    expect(quote.totalXof).toBe(15000);
    expect(quote.lines[0].multiplier).toBe(1.5);
  });

  it("does not invent a price when a billable feature has no configured tariff", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-4",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item({ tariffRuleId: "missing-rule" })],
      tariffRules: [],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.customerCanAccept).toBe(false);
    expect(quote.totalXof).toBe(0);
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "learners", code: "missing_tariff" }),
      expect.objectContaining({ itemId: "__quote__", code: "missing_primary_line" }),
    ]);
  });

  it("does not apply a tariff configured for a different domain or module", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-5",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item({ domainId: "health" })],
      tariffRules: [rule],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.customerCanAccept).toBe(false);
    expect(quote.reviewReasons[0].code).toBe("tariff_scope_mismatch");
  });

  it("does not double-charge a shared function represented by multiple modules", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-6",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [
        item(),
        item({ id: "learners-copy", moduleId: "student_portal", label: "Accès aux apprenants" }),
      ],
      tariffRules: [rule],
    });

    expect(quote.totalXof).toBe(20000);
    expect(quote.lines[1]).toMatchObject({ amountXof: 0, status: "included" });
  });

  it("requires review when the selected complexity has no configured multiplier", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-7",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [item({ complexity: "very_complex" })],
      tariffRules: [{ ...rule, complexityMultipliers: { standard: 1 } }],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.reviewReasons[0].code).toBe("missing_complexity_multiplier");
  });

  it("does not add separately billed stages to a packaged product price", () => {
    const packageRule = { ...rule, id: "complete-product", unitPriceXof: 50000 };
    const stageRule = { ...rule, id: "design-stage", unitPriceXof: 10000 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-package",
      journey: "drt",
      commercialMode: "packaged_product",
      tariffVersion: "2026-11",
      items: [
        item({ id: "package", label: "Produit complet", commercialRole: "package", tariffRuleId: "complete-product", billingKey: "complete-product", quantity: 1 }),
        item({ id: "design", label: "Étape de conception", commercialRole: "stage", tariffRuleId: "design-stage", billingKey: "design-stage", quantity: 1 }),
      ],
      tariffRules: [packageRule, stageRule],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.totalXof).toBe(50000);
    expect(quote.customerTotalXof).toBe(50000);
    expect(quote.totalGdj).toBe(200000);
    expect(quote.lines[1]).toMatchObject({ amountXof: 0, status: "requires_review" });
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "design", code: "commercial_mode_conflict" }),
    ]);
  });

  it("does not add a project total to separately billed modules in modular mode", () => {
    const packageRule = { ...rule, id: "project-total", unitPriceXof: 90000 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-modular",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "2026-11",
      items: [
        item({ id: "project-total", label: "Total du projet", commercialRole: "package", tariffRuleId: "project-total", billingKey: "project-total" }),
        item({ id: "module-a", label: "Module A", commercialRole: "module", tariffRuleId: "module-learners", billingKey: "module-a" }),
      ],
      tariffRules: [packageRule, rule],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.totalXof).toBe(20000);
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "project-total", code: "commercial_mode_conflict" }),
    ]);
  });

  it("keeps external provider costs separate from MerKora service totals", () => {
    const packageRule = { ...rule, id: "complete-product", unitPriceXof: 50000 };
    const domainRule = { ...rule, id: "external-domain", unitPriceXof: 15000 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-external",
      journey: "catalogue",
      commercialMode: "packaged_product",
      tariffVersion: "2026-11",
      items: [
        item({ id: "package", commercialRole: "package", tariffRuleId: "complete-product", billingKey: "complete-product", quantity: 1 }),
        item({ id: "domain", label: "Nom de domaine", commercialRole: "external_cost", tariffRuleId: "external-domain", billingKey: "domain", quantity: 1 }),
      ],
      tariffRules: [packageRule, domainRule],
    });

    expect(quote.totalXof).toBe(50000);
    expect(quote.externalCostsXof).toBe(15000);
    expect(quote.customerTotalXof).toBe(65000);
    expect(quote.totalGdj).toBe(200000);
    expect(quote.lines[1]).toMatchObject({ status: "priced", amountXof: 15000, amountGdj: 0, commercialRole: "external_cost" });
  });

  it("requires one billable package line in packaged-product mode", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-no-package",
      journey: "drt",
      commercialMode: "packaged_product",
      tariffVersion: "2026-11",
      items: [item({ id: "stage", commercialRole: "stage", billingTreatment: "included" })],
      tariffRules: [rule],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "__quote__", code: "missing_primary_line" }),
    ]);
  });

  it("prices standalone services without adding project modules or stage totals", () => {
    const serviceRule = { ...rule, id: "standalone-service", unitPriceXof: 3000 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-standalone",
      journey: "idp",
      commercialMode: "standalone_service",
      tariffVersion: "2026-11",
      items: [
        item({ id: "extra", label: "Service supplémentaire", commercialRole: "standalone_service", tariffRuleId: "standalone-service", billingKey: "extra" }),
      ],
      tariffRules: [serviceRule],
    });

    expect(quote.status).toBe("ready");
    expect(quote.totalXof).toBe(6000);
  });

  it("can quote external costs separately without adding MerKora service revenue", () => {
    const externalRule = { ...rule, id: "hosting", unitPriceXof: 6000 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-external-only",
      journey: "drt",
      commercialMode: "external_costs",
      tariffVersion: "2026-11",
      items: [
        item({ id: "hosting", label: "Hébergement externe", commercialRole: "external_cost", tariffRuleId: "hosting", billingKey: "hosting" }),
      ],
      tariffRules: [externalRule],
    });

    expect(quote.status).toBe("ready");
    expect(quote.totalXof).toBe(0);
    expect(quote.externalCostsXof).toBe(12000);
    expect(quote.customerTotalXof).toBe(12000);
    expect(quote.customerTotalGdj).toBe(48000);
  });

  it("does not sum multiple complete-product prices when the package mode is ambiguous", () => {
    const packageA = { ...rule, id: "package-a", unitPriceXof: 50000 };
    const packageB = { ...rule, id: "package-b", unitPriceXof: 80000 };
    const quote = buildAutomaticQuote({
      quoteId: "quote-multiple-packages",
      journey: "catalogue",
      commercialMode: "packaged_product",
      tariffVersion: "2026-11",
      items: [
        item({ id: "package-a", commercialRole: "package", tariffRuleId: "package-a", billingKey: "package-a", quantity: 1 }),
        item({ id: "package-b", commercialRole: "package", tariffRuleId: "package-b", billingKey: "package-b", quantity: 1 }),
      ],
      tariffRules: [packageA, packageB],
    });

    expect(quote.status).toBe("provisional");
    expect(quote.totalXof).toBe(0);
    expect(quote.lines.every((line) => line.status === "requires_review" && line.amountXof === 0)).toBe(true);
    expect(quote.reviewReasons).toEqual([
      expect.objectContaining({ itemId: "__quote__", code: "multiple_primary_lines" }),
      expect.objectContaining({ itemId: "__quote__", code: "missing_primary_line" }),
    ]);
  });

  it("converts FCFA/XOF to GDJ using the approved four-to-one ratio", () => {
    expect(xofToGdj(250)).toBe(1000);
    expect(xofToGdj(1)).toBe(4);
    expect(xofToGdj(0)).toBe(0);
    expect(() => xofToGdj(-1)).toThrow();
    expect(() => xofToGdj(1.5)).toThrow();
  });

  it("sets the approved fifteen-day validity window on every quote snapshot", () => {
    const quote = buildAutomaticQuote({
      quoteId: "quote-validity",
      journey: "idp",
      commercialMode: "standalone_service",
      tariffVersion: "2026-11",
      items: [item({ commercialRole: "standalone_service", tariffRuleId: "module-learners" })],
      tariffRules: [rule],
      createdAt: "2026-11-29T12:00:00.000Z",
    });

    expect(quote.validityDays).toBe(15);
    expect(quote.expiresAt).toBe("2026-12-14T12:00:00.000Z");
  });

  it("rejects an invalid quote creation timestamp", () => {
    expect(() => buildAutomaticQuote({
      quoteId: "quote-invalid-date",
      journey: "idp",
      commercialMode: "standalone_service",
      tariffVersion: "2026-11",
      items: [item({ commercialRole: "standalone_service", tariffRuleId: "module-learners" })],
      tariffRules: [rule],
      createdAt: "not-a-date",
    })).toThrow(/date de création/i);
  });

});