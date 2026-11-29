import { describe, expect, it } from "vitest";
import { calculatePctdQuote, type QuoteTariff } from "./quote-calculator";

const tariff = (ruleKey: string, unitPriceXof: number, billingMode: QuoteTariff["billingMode"] = "fixed"): QuoteTariff => ({
  ruleKey, label: ruleKey, billingMode, unitPriceXof, unitLabel: "module",
  complexityMultipliers: { simple: 0.8, standard: 1, complex: 1.5, very_complex: 2 },
});

describe("PCTD quote calculation", () => {
  it("keeps a packaged product as one customer charge and treats production stages as informational", () => {
    const result = calculatePctdQuote({
      mode: "packaged",
      lines: [
        { tariff: tariff("product-global", 100000), quantity: 1, complexity: "standard" },
        { tariff: tariff("design-stage", 20000), quantity: 1, complexity: "standard", internalStage: true },
        { tariff: tariff("build-stage", 50000), quantity: 1, complexity: "standard", internalStage: true },
      ],
      externalCostsXof: 15000,
    });

    expect(result.serviceSubtotalXof).toBe(100000);
    expect(result.externalCostsXof).toBe(15000);
    expect(result.customerTotalXof).toBe(115000);
    expect(result.serviceSubtotalGdj).toBe(400000);
    expect(result.lines.filter((line) => line.informationalOnly).every((line) => line.amountXof === 20000 || line.amountXof === 50000)).toBe(true);
  });

  it("adds only selected modules in a modular project and converts only MerKora services to GDJ", () => {
    const result = calculatePctdQuote({
      mode: "modular",
      lines: [
        { tariff: tariff("crm", 30000), quantity: 1, complexity: "standard" },
        { tariff: tariff("booking", 20000), quantity: 2, complexity: "complex" },
      ],
      externalCostsXof: 10000,
    });

    expect(result.serviceSubtotalXof).toBe(90000);
    expect(result.externalCostsXof).toBe(10000);
    expect(result.customerTotalXof).toBe(100000);
    expect(result.serviceSubtotalGdj).toBe(360000);
  });

  it("marks an unpriced manual-review tariff provisional instead of inventing a price", () => {
    const result = calculatePctdQuote({
      mode: "standalone",
      lines: [{ tariff: tariff("special-study", 0, "manual_review"), quantity: 1, complexity: "standard" }],
    });

    expect(result.status).toBe("provisional");
    expect(result.serviceSubtotalXof).toBe(0);
    expect(result.reviewReasons).toHaveLength(1);
  });

  it("keeps included lines at zero and rejects invalid quantities", () => {
    const result = calculatePctdQuote({
      mode: "modular",
      lines: [{ tariff: tariff("included-support", 0, "included"), quantity: 1, complexity: "standard" }],
    });
    expect(result.serviceSubtotalXof).toBe(0);
    expect(() => calculatePctdQuote({
      mode: "standalone",
      lines: [{ tariff: tariff("x", 1000), quantity: 0, complexity: "standard" }],
    })).toThrow(/quantité/i);
  });

  it("rejects a packaged quote with multiple billable lines to prevent double counting", () => {
    expect(() => calculatePctdQuote({
      mode: "packaged",
      lines: [
        { tariff: tariff("global", 100000), quantity: 1, complexity: "standard" },
        { tariff: tariff("module", 20000), quantity: 1, complexity: "standard" },
      ],
    })).toThrow(/une seule ligne principale/i);
  });

  it("sets the commercial quote validity to fifteen days", () => {
    const result = calculatePctdQuote({
      mode: "standalone",
      lines: [{ tariff: tariff("audit", 5000), quantity: 1, complexity: "simple" }],
    });
    expect(result.validityDays).toBe(15);
  });
});
