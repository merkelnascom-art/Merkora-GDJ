import { describe, expect, it } from "vitest";
import {
  GDJ_PER_XOF,
  MERKORA_TARIFF_CATALOG,
  NEW_ACCOUNT_BONUS_GDJ,
  REFERRAL_BONUS_GDJ,
  SUBSCRIPTION_INVITEE_LIMITS,
  SUBSCRIPTION_PLANS,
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
    expect(SUBSCRIPTION_PLANS.essentiel).toEqual({ priceXof: 2500, priceGdj: 10000, invitedActiveLimit: 3 });
    expect(SUBSCRIPTION_PLANS.createur).toEqual({ priceXof: 7500, priceGdj: 30000, invitedActiveLimit: 5 });
  });

  it("returns a quote in GDJ while preserving the origin status", () => {
    const quote = quoteTariff("HST-WEB-004", "essential");
    expect(quote.priceXof).toBe(60000);
    expect(quote.priceGdj).toBe(240000);
    expect(quote.status).toBe("historical-recovered");
  });

  it("totals basket lines individually and never authorizes a debit", () => {
    const basket = quoteBasket([
      { code: "HST-WEB-004", tier: "essential" },
      { code: "INT-005", tier: "standard", quantity: 2 },
    ]);
    expect(basket.totalGdj).toBe(basket.items.reduce((sum, line) => sum + line.lineTotalGdj, 0));
    expect(basket.debitAllowed).toBe(false);
    expect(basket.requiresClientAcceptance).toBe(true);
  });

  it("rejects unknown tariff codes and invalid quantities", () => {
    expect(() => quoteTariff("UNKNOWN", "essential")).toThrow("Tarif inconnu");
    expect(() => quoteTariff("API-001", "essential")).toThrow("Tarif interne non facturable au client");
    expect(() => quoteBasket([{ code: "HST-WEB-004", tier: "essential", quantity: 0 }])).toThrow();
  });
});
