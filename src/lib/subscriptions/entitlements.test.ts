import { describe, expect, it } from "vitest";
import {
  SUBSCRIPTION_PLANS,
  evaluateMockupGeneration,
  canUseProjectComplexity,
  isAdminSubscriptionStatus,
  canCreatePrototype,
  canUseSubscriptionResource,
  evaluateAnnualRenewalBonus,
  evaluateMonthlyRenewal,
  evaluateSubscriptionAccess,
  type SubscriptionUsage,
} from "./entitlements";

const usage: SubscriptionUsage = {
  activeProjects: 2, users: 1, prototypesByProject: [1], workspaces: 1, invitedClients: 2,
};

describe("MerKora subscription entitlements", () => {
  it("accepts every status exposed by the administrator subscription controls", () => {
    expect(isAdminSubscriptionStatus("active")).toBe(true);
    expect(isAdminSubscriptionStatus("pending_admin_review")).toBe(true);
    expect(isAdminSubscriptionStatus("suspended")).toBe(true);
    expect(isAdminSubscriptionStatus("cancelled")).toBe(true);
    expect(isAdminSubscriptionStatus("unknown")).toBe(false);
  });

  it("keeps the four approved subscription prices and capacities explicit", () => {
    expect(SUBSCRIPTION_PLANS.essentiel.priceXof).toEqual({ monthly: 2500, yearly: 25000 });
    expect(SUBSCRIPTION_PLANS.createur.priceXof).toEqual({ monthly: 7500, yearly: 75000 });
    expect(SUBSCRIPTION_PLANS.organisation.priceXof).toEqual({ monthly: 20000, yearly: 200000 });
    expect(SUBSCRIPTION_PLANS.decouverte.initialBonusGdj).toBe(0);
  });

  it("enforces project, collaborator, invite and prototype limits", () => {
    expect(canUseSubscriptionResource("essentiel", usage, "activeProjects")).toBe(true);
    expect(canUseSubscriptionResource("essentiel", { ...usage, activeProjects: 3 }, "activeProjects")).toBe(false);
    expect(canUseSubscriptionResource("createur", { ...usage, users: 3 }, "users")).toBe(true);
    expect(canUseSubscriptionResource("createur", { ...usage, invitedClients: 5 }, "invitedClients")).toBe(false);
    expect(canCreatePrototype("essentiel", 1)).toBe(true);
    expect(canCreatePrototype("essentiel", 2)).toBe(false);
  });


  it("sets explicit mockup quotas and progressively higher project complexity by plan", () => {
    expect(SUBSCRIPTION_PLANS.decouverte.mockupsPerProject).toBe(0);
    expect(SUBSCRIPTION_PLANS.essentiel.mockupsPerProject).toBe(2);
    expect(SUBSCRIPTION_PLANS.createur.mockupsPerProject).toBe(3);
    expect(SUBSCRIPTION_PLANS.organisation.mockupsPerProject).toBe(4);
    expect(SUBSCRIPTION_PLANS.essentiel.includedModificationsPerProject).toBe(0);
    expect(SUBSCRIPTION_PLANS.createur.includedModificationsPerProject).toBe(1);
    expect(SUBSCRIPTION_PLANS.organisation.includedModificationsPerProject).toBe(3);
    expect(canUseProjectComplexity("essentiel", "standard")).toBe(true);
    expect(canUseProjectComplexity("essentiel", "complex")).toBe(false);
    expect(canUseProjectComplexity("createur", "complex")).toBe(true);
    expect(canUseProjectComplexity("organisation", "very_complex")).toBe(true);
  });

  it("allows included mockups only within the current active subscription quota", () => {
    expect(evaluateMockupGeneration({ planId: "essentiel", used: 1, subscriptionActive: true }))
      .toMatchObject({ allowed: true, included: true, limit: 2, remainingAfterGeneration: 0, tier: "simple" });
    expect(evaluateMockupGeneration({ planId: "createur", used: 3, subscriptionActive: true }))
      .toMatchObject({ allowed: false, reason: "quota_exhausted", overagePriceXof: 500, tier: "creator" });
    expect(evaluateMockupGeneration({ planId: "organisation", used: 0, subscriptionActive: false }))
      .toMatchObject({ allowed: false, reason: "subscription_inactive" });
    expect(() => evaluateMockupGeneration({ planId: "essentiel", used: -1, subscriptionActive: true })).toThrow();
  });

  it("requires an explicit contract seat limit for Organisation", () => {
    expect(canUseSubscriptionResource("organisation", { ...usage, users: 5 }, "users")).toBe(false);
    expect(canUseSubscriptionResource("organisation", { ...usage, users: 5 }, "users", 10)).toBe(true);
    expect(canUseSubscriptionResource("organisation", { ...usage, users: 10 }, "users", 10)).toBe(false);
  });

  it("does not renew automatically by default and never partially debits", () => {
    expect(evaluateMonthlyRenewal({ planId: "decouverte", availableGdj: 0, autoRenewEnabled: true }))
      .toMatchObject({ eligible: false, debitGdj: 0, bonusGdj: 0, reason: "free_plan" });
    expect(evaluateMonthlyRenewal({ planId: "essentiel", availableGdj: 50000, autoRenewEnabled: false }))
      .toMatchObject({ eligible: false, debitGdj: 0, bonusGdj: 0, reason: "auto_renew_disabled" });
    expect(evaluateMonthlyRenewal({ planId: "essentiel", availableGdj: 9999, autoRenewEnabled: true }))
      .toMatchObject({ eligible: false, debitGdj: 10000, bonusGdj: 0, reason: "insufficient_balance" });
  });

  it("credits loyalty bonus only after a fully funded monthly renewal", () => {
    expect(evaluateMonthlyRenewal({ planId: "essentiel", availableGdj: 10000, autoRenewEnabled: true }))
      .toMatchObject({ eligible: true, debitGdj: 10000, bonusGdj: 7500 });
    expect(evaluateMonthlyRenewal({ planId: "createur", availableGdj: 30000, autoRenewEnabled: true }))
      .toMatchObject({ eligible: true, debitGdj: 30000, bonusGdj: 22500 });
    expect(evaluateMonthlyRenewal({ planId: "organisation", availableGdj: 80000, autoRenewEnabled: true }))
      .toMatchObject({ eligible: true, debitGdj: 80000, bonusGdj: 60000 });
  });

  it("keeps the 15-day and 20-day grace periods without automatic suspension or deletion", () => {
    expect(SUBSCRIPTION_PLANS.essentiel.graceDays).toBe(15);
    expect(SUBSCRIPTION_PLANS.createur.graceDays).toBe(15);
    expect(SUBSCRIPTION_PLANS.organisation.graceDays).toBe(20);
    expect(evaluateSubscriptionAccess({
      planId: "organisation",
      expiresAt: "2026-11-01T00:00:00.000Z",
      now: "2026-11-15T00:00:00.000Z",
    })).toMatchObject({ status: "grace_period", daysRemaining: 6 });
    expect(evaluateSubscriptionAccess({
      planId: "essentiel",
      expiresAt: "2026-11-01T00:00:00.000Z",
      now: "2026-11-20T00:00:00.000Z",
    })).toMatchObject({ status: "pending_admin_review", automaticSuspension: false, dataDeletion: false });
  });

  it("does not invent an annual GDJ bonus before the annual commercial rule is confirmed", () => {
    expect(evaluateAnnualRenewalBonus("organisation"))
      .toMatchObject({ eligible: false, bonusGdj: 0, reason: "annual_bonus_unconfirmed" });
  });
});



  it("keeps mockup counters independent for each project", () => {
    expect(evaluateMockupGeneration({ planId: "createur", used: 0, subscriptionActive: true }))
      .toMatchObject({ allowed: true, limit: 3, remainingAfterGeneration: 2 });
    expect(evaluateMockupGeneration({ planId: "createur", used: 2, subscriptionActive: true }))
      .toMatchObject({ allowed: true, limit: 3, remainingAfterGeneration: 0 });
    expect(evaluateMockupGeneration({ planId: "createur", used: 3, subscriptionActive: true }))
      .toMatchObject({ allowed: false, reason: "quota_exhausted" });
    // A new project has its own counter, so it starts at zero rather than inheriting the previous project's usage.
    expect(evaluateMockupGeneration({ planId: "createur", used: 0, subscriptionActive: true }))
      .toMatchObject({ allowed: true, remainingAfterGeneration: 2 });
  });

describe("MerKora included project orders", () => {
  it("grants exactly 2, 3 and 5 project orders per paid subscription period", async () => {
    const { getProjectOrderLimit } = await import("./entitlements");
    expect(getProjectOrderLimit("decouverte")).toBe(0);
    expect(getProjectOrderLimit("essentiel")).toBe(2);
    expect(getProjectOrderLimit("createur")).toBe(3);
    expect(getProjectOrderLimit("organisation")).toBe(5);
  });

  it("consumes a project right at confirmed order, never during drafting", async () => {
    const { evaluateProjectOrder } = await import("./entitlements");
    expect(evaluateProjectOrder({ planId: "essentiel", used: 0, subscriptionActive: true }))
      .toMatchObject({ allowed: true, limit: 2, remainingBeforeOrder: 2, remainingAfterOrder: 1 });
    expect(evaluateProjectOrder({ planId: "essentiel", used: 1, subscriptionActive: true }))
      .toMatchObject({ allowed: true, limit: 2, remainingBeforeOrder: 1, remainingAfterOrder: 0 });
  });

  it("blocks an order when the allowance is exhausted or the paid subscription is inactive", async () => {
    const { evaluateProjectOrder } = await import("./entitlements");
    expect(evaluateProjectOrder({ planId: "essentiel", used: 2, subscriptionActive: true }))
      .toMatchObject({ allowed: false, reason: "quota_exhausted", remainingBeforeOrder: 0 });
    expect(evaluateProjectOrder({ planId: "createur", used: 0, subscriptionActive: false }))
      .toMatchObject({ allowed: false, reason: "subscription_inactive" });
  });

  it("rejects invalid usage counters rather than granting extra project orders", async () => {
    const { evaluateProjectOrder } = await import("./entitlements");
    expect(() => evaluateProjectOrder({ planId: "organisation", used: -1, subscriptionActive: true })).toThrow();
    expect(() => evaluateProjectOrder({ planId: "organisation", used: 1.5, subscriptionActive: true })).toThrow();
  });
});
