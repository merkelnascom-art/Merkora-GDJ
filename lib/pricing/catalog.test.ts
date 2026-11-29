import { describe, expect, it } from "vitest";
import {
  GDJ_PER_XOF,
  MERKORA_TARIFF_CATALOG,
  NEW_ACCOUNT_BONUS_GDJ,
  REFERRAL_BONUS_GDJ,
  SUBSCRIPTION_INVITEE_LIMITS,
  SUBSCRIPTION_PLANS,
  getTariff,
  gdjToXof,
  quoteBasket,
  quoteTariff,
  xofToGdj,
} from "./catalog";

describe("MerKora master tariff catalog", () => {
  it("contains more than 100 project, module and service entries", () => {
    expect(MERKORA_TARIFF_CATALOG.length).toBeGreaterThan(100);
  });

  it("preserves the agreed GDJ conversion and welcome/referral credits", () => {
    expect(GDJ_PER_XOF).toBe(4);
    expect(xofToGdj(250)).toBe(1000);
    expect(gdjToXof(2000)).toBe(500);
    expect(NEW_ACCOUNT_BONUS_GDJ).toBe(2000);
    expect(REFERRAL_BONUS_GDJ).toBe(1000);
    expect(SUBSCRIPTION_INVITEE_LIMITS).toEqual({ essentiel: 3, createur: 5 });
    expect(SUBSCRIPTION_PLANS.essentiel).toMatchObject({ priceXof: 2500, yearlyPriceXof: 25000, monthlyPriceGdj: 10000, initialBonusGdj: 5000, renewalBonusGdj: 7500, activeProjects: 3, prototypesPerProject: 2, invitedActiveLimit: 3 });
    expect(SUBSCRIPTION_PLANS.createur).toMatchObject({
      priceXof: 7500, yearlyPriceXof: 75000, monthlyPriceGdj: 30000,
      initialBonusGdj: 15000, renewalBonusGdj: 22500,
      activeProjects: 6, users: 4, workspaces: 3, invitedActiveLimit: 5,
    });
    expect(SUBSCRIPTION_PLANS.organisation).toMatchObject({
      priceXof: 20000, yearlyPriceXof: 200000, monthlyPriceGdj: 80000,
      initialBonusGdj: 40000, renewalBonusGdj: 60000,
      activeProjects: 10, prototypesPerProject: 5, invitedActiveLimit: null,
      graceDays: 20,
    });
  });

  it("includes affordable hosting, domain, backup and maintenance tariffs", () => {
    expect(getTariff("INF-001")?.billingUnit).toBe("year");
    expect(getTariff("INF-003")?.tiers.low.merkoraXof).toBeLessThanOrEqual(2500);
    expect(getTariff("INF-003")?.tiers.medium.merkoraXof).toBe(getTariff("INF-003")?.tiers.low.merkoraXof);
    expect(getTariff("SUB-003")?.tiers.high.merkoraXof).toBe(20000);
    expect(getTariff("INF-008")?.billingUnit).toBe("month");
    expect(getTariff("INF-009")).toBeDefined();
    expect(getTariff("INF-012")).toBeDefined();
  });

  it("returns an accessible reconstructed quote in GDJ", () => {
    const quote = quoteTariff("WEB-007", "low");
    expect(quote.priceXof).toBe(24000);
    expect(quote.priceGdj).toBe(96000);
    expect(quote.status).toBe("reconstructed");
    expect(quoteTariff("WEB-007", "very_high").priceXof).toBe(52500);
  });

  it("totals basket lines individually and never authorizes a debit", () => {
    const basket = quoteBasket([
      { code: "WEB-007", tier: "low" },
      { code: "INT-005", tier: "medium", quantity: 2 },
    ]);
    expect(basket.totalGdj).toBe(basket.items.reduce((sum, line) => sum + line.lineTotalGdj, 0));
    expect(basket.debitAllowed).toBe(false);
    expect(basket.requiresClientAcceptance).toBe(true);
  });

  it("rejects unknown tariff codes and invalid quantities", () => {
    expect(() => quoteTariff("UNKNOWN", "low")).toThrow("Tarif inconnu");
    expect(() => quoteTariff("API-001", "low")).toThrow("Tarif interne non facturable au client");
    expect(() => quoteBasket([{ code: "WEB-007", tier: "low", quantity: 0 }])).toThrow();
  });
});
