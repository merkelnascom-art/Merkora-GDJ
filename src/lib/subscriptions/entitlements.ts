export type SubscriptionPlanId = "decouverte" | "essentiel" | "createur" | "organisation";
export type SubscriptionPeriod = "monthly" | "yearly";
export type ProjectComplexity = "simple" | "standard" | "complex" | "very_complex";

export type SubscriptionPlan = {
  id: SubscriptionPlanId;
  label: string;
  priceXof: { monthly: number; yearly: number };
  gdjEquivalentMonthly: number;
  initialBonusGdj: number;
  renewalBaseGdj: number;
  renewalLoyaltyGdj: number;
  activeProjects: number | null;
  /** Project realization orders included in one paid billing period. */
  projectOrdersPerPeriod: number;
  /** Mockup engine available through this plan. */
  mockupTier: "simple" | "creator" | "organization";
  /** Legacy simple mockup allowance retained for existing UI compatibility. */
  simpleMockupsPerPeriod: number;
  /** Included mockup generations available independently for each project. */
  mockupsPerProject: number;
  /** Legacy compatibility field; mirrors the per-project quota, not a period-wide pool. */
  mockupsPerPeriod: number;
  /** Included evolution changes available for each ordered project. */
  includedModificationsPerProject: number;
  /** Highest project complexity available without upgrading. */
  maxProjectComplexity: ProjectComplexity;
  users: number | null;
  prototypesPerProject: number | null;
  workspaces: number | null;
  invitedClients: number | null;
  organizationGraceDays: number;
  graceDays: number;
  autoRenewDefault: false;
};

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlan> = {
  decouverte: {
    id: "decouverte", label: "Découverte", priceXof: { monthly: 0, yearly: 0 },
    gdjEquivalentMonthly: 0, initialBonusGdj: 0, renewalBaseGdj: 0, renewalLoyaltyGdj: 0,
    activeProjects: 1, projectOrdersPerPeriod: 0, mockupTier: "simple", simpleMockupsPerPeriod: 0, mockupsPerProject: 0, mockupsPerPeriod: 0, includedModificationsPerProject: 0, maxProjectComplexity: "simple",
    users: 1, prototypesPerProject: 0, workspaces: 1, invitedClients: 0,
    organizationGraceDays: 0, graceDays: 0, autoRenewDefault: false,
  },
  essentiel: {
    id: "essentiel", label: "Essentiel", priceXof: { monthly: 2500, yearly: 25000 },
    gdjEquivalentMonthly: 10000, initialBonusGdj: 5000, renewalBaseGdj: 5000, renewalLoyaltyGdj: 2500,
    activeProjects: 3, projectOrdersPerPeriod: 2, mockupTier: "simple", simpleMockupsPerPeriod: 2, mockupsPerProject: 2, mockupsPerPeriod: 2, includedModificationsPerProject: 0, maxProjectComplexity: "standard",
    users: 1, prototypesPerProject: 2, workspaces: 1, invitedClients: 3,
    organizationGraceDays: 0, graceDays: 15, autoRenewDefault: false,
  },
  createur: {
    id: "createur", label: "Créateur", priceXof: { monthly: 7500, yearly: 75000 },
    gdjEquivalentMonthly: 30000, initialBonusGdj: 15000, renewalBaseGdj: 15000, renewalLoyaltyGdj: 7500,
    activeProjects: 6, projectOrdersPerPeriod: 3, mockupTier: "creator", simpleMockupsPerPeriod: 0, mockupsPerProject: 3, mockupsPerPeriod: 3, includedModificationsPerProject: 1, maxProjectComplexity: "complex",
    users: 4, prototypesPerProject: 3, workspaces: 3, invitedClients: 5,
    organizationGraceDays: 0, graceDays: 15, autoRenewDefault: false,
  },
  organisation: {
    id: "organisation", label: "Organisation", priceXof: { monthly: 20000, yearly: 200000 },
    gdjEquivalentMonthly: 80000, initialBonusGdj: 40000, renewalBaseGdj: 40000, renewalLoyaltyGdj: 20000,
    activeProjects: 10, projectOrdersPerPeriod: 5, mockupTier: "organization", simpleMockupsPerPeriod: 0, mockupsPerProject: 4, mockupsPerPeriod: 4, includedModificationsPerProject: 3, maxProjectComplexity: "very_complex",
    users: null, prototypesPerProject: 4, workspaces: null, invitedClients: null,
    organizationGraceDays: 20, graceDays: 20, autoRenewDefault: false,
  },
};


export const ADMIN_SUBSCRIPTION_STATUSES = [
  "active",
  "pending_admin_review",
  "suspended",
  "cancelled",
] as const;
export type AdminSubscriptionStatus = (typeof ADMIN_SUBSCRIPTION_STATUSES)[number];

export function isAdminSubscriptionStatus(value: string): value is AdminSubscriptionStatus {
  return ADMIN_SUBSCRIPTION_STATUSES.includes(value as AdminSubscriptionStatus);
}


export type MockupAllowanceDecision =
  | { allowed: true; included: true; limit: number; used: number; remainingAfterGeneration: number; tier: SubscriptionPlan["mockupTier"] }
  | { allowed: false; included: false; limit: number; used: number; remaining: 0; tier: SubscriptionPlan["mockupTier"]; reason: "subscription_inactive" | "quota_exhausted"; overagePriceXof: number };

/** Conservative per-generation overage prices; wallet charging remains server-authoritative. */
export const MOCKUP_OVERAGE_PRICE_XOF: Record<SubscriptionPlanId, number> = {
  decouverte: 500,
  essentiel: 500,
  createur: 500,
  organisation: 500,
};

export function evaluateMockupGeneration(input: {
  planId: SubscriptionPlanId;
  used: number;
  subscriptionActive: boolean;
}): MockupAllowanceDecision {
  if (!Number.isSafeInteger(input.used) || input.used < 0) {
    throw new Error("Le nombre de maquettes utilisées doit être un entier positif ou nul.");
  }
  const plan = SUBSCRIPTION_PLANS[input.planId];
  const limit = plan.mockupsPerProject;
  const remaining = Math.max(0, limit - input.used);
  if (!input.subscriptionActive) {
    return { allowed: false, included: false, limit, used: input.used, remaining: 0, tier: plan.mockupTier, reason: "subscription_inactive", overagePriceXof: MOCKUP_OVERAGE_PRICE_XOF[input.planId] };
  }
  if (remaining === 0) {
    return { allowed: false, included: false, limit, used: input.used, remaining: 0, tier: plan.mockupTier, reason: "quota_exhausted", overagePriceXof: MOCKUP_OVERAGE_PRICE_XOF[input.planId] };
  }
  return { allowed: true, included: true, limit, used: input.used, remainingAfterGeneration: remaining - 1, tier: plan.mockupTier };
}

const COMPLEXITY_RANK: Record<ProjectComplexity, number> = {
  simple: 0, standard: 1, complex: 2, very_complex: 3,
};

export function canUseProjectComplexity(planId: SubscriptionPlanId, complexity: ProjectComplexity): boolean {
  return COMPLEXITY_RANK[complexity] <= COMPLEXITY_RANK[SUBSCRIPTION_PLANS[planId].maxProjectComplexity];
}

export type SubscriptionUsage = {
  activeProjects: number;
  users: number;
  prototypesByProject: number[];
  workspaces: number;
  invitedClients: number;
};

export type SubscriptionResource = "activeProjects" | "users" | "workspaces" | "invitedClients";

export function canUseSubscriptionResource(
  planId: SubscriptionPlanId,
  usage: SubscriptionUsage,
  resource: SubscriptionResource,
  organizationContractLimit?: number,
): boolean {
  const limit = SUBSCRIPTION_PLANS[planId][resource];
  const effectiveLimit = limit ?? (planId === "organisation" ? organizationContractLimit : undefined);
  if (effectiveLimit === undefined || effectiveLimit === null) return false;
  return usage[resource] < effectiveLimit;
}

export function canCreatePrototype(
  planId: SubscriptionPlanId,
  currentProjectPrototypeCount: number,
): boolean {
  const limit = SUBSCRIPTION_PLANS[planId].prototypesPerProject;
  return Number.isSafeInteger(currentProjectPrototypeCount) &&
    currentProjectPrototypeCount >= 0 &&
    limit !== null &&
    currentProjectPrototypeCount < limit;
}

export type RenewalDecision =
  | { eligible: true; debitGdj: number; bonusGdj: number; reason: "sufficient_balance" }
  | { eligible: false; debitGdj: number; bonusGdj: 0; reason: "insufficient_balance" | "auto_renew_disabled" | "annual_bonus_unconfirmed" | "free_plan" };

export function evaluateMonthlyRenewal(input: {
  planId: SubscriptionPlanId;
  availableGdj: number;
  autoRenewEnabled: boolean;
}): RenewalDecision {
  const plan = SUBSCRIPTION_PLANS[input.planId];
  if (!input.autoRenewEnabled) return { eligible: false, debitGdj: 0, bonusGdj: 0, reason: "auto_renew_disabled" };
  if (!Number.isSafeInteger(input.availableGdj) || input.availableGdj < 0) {
    throw new Error("Le solde GDJ disponible doit être un entier positif ou nul.");
  }
  if (plan.id === "decouverte") return { eligible: false, debitGdj: 0, bonusGdj: 0, reason: "free_plan" };
  const debitGdj = plan.gdjEquivalentMonthly;
  if (input.availableGdj < debitGdj) {
    return { eligible: false, debitGdj, bonusGdj: 0, reason: "insufficient_balance" };
  }
  return {
    eligible: true,
    debitGdj,
    bonusGdj: plan.renewalBaseGdj + plan.renewalLoyaltyGdj,
    reason: "sufficient_balance",
  };
}

export type SubscriptionAccessDecision =
  | { status: "active"; daysRemaining: null; automaticSuspension: false; dataDeletion: false }
  | { status: "grace_period"; daysRemaining: number; automaticSuspension: false; dataDeletion: false }
  | { status: "pending_admin_review"; daysRemaining: 0; automaticSuspension: false; dataDeletion: false };

/** After grace expiry, access is reviewed by an administrator; no automatic suspension or deletion occurs. */
export function evaluateSubscriptionAccess(input: {
  planId: SubscriptionPlanId;
  expiresAt: string;
  now: string;
}): SubscriptionAccessDecision {
  const expiry = Date.parse(input.expiresAt);
  const now = Date.parse(input.now);
  if (!Number.isFinite(expiry) || !Number.isFinite(now)) {
    throw new Error("Les dates d'abonnement doivent être valides.");
  }
  if (now <= expiry) {
    return { status: "active", daysRemaining: null, automaticSuspension: false, dataDeletion: false };
  }
  const graceEndsAt = expiry + SUBSCRIPTION_PLANS[input.planId].graceDays * 24 * 60 * 60 * 1000;
  if (now <= graceEndsAt) {
    const daysRemaining = Math.ceil((graceEndsAt - now) / (24 * 60 * 60 * 1000));
    return { status: "grace_period", daysRemaining, automaticSuspension: false, dataDeletion: false };
  }
  return { status: "pending_admin_review", daysRemaining: 0, automaticSuspension: false, dataDeletion: false };
}

/** Annual bonus handling is deliberately blocked until the commercial rule is confirmed. */
export function evaluateAnnualRenewalBonus(planId: SubscriptionPlanId): RenewalDecision {
  return {
    eligible: false,
    debitGdj: 0,
    bonusGdj: 0,
    reason: "annual_bonus_unconfirmed",
  };
}


export function getProjectOrderLimit(planId: SubscriptionPlanId): number {
  return SUBSCRIPTION_PLANS[planId].projectOrdersPerPeriod;
}

export type ProjectOrderDecision =
  | { allowed: true; limit: number; remainingBeforeOrder: number; remainingAfterOrder: number }
  | { allowed: false; limit: number; remainingBeforeOrder: number; reason: "subscription_inactive" | "quota_exhausted" };

/** Pure policy only. The authoritative counter is consumed atomically by the database when a project order is confirmed. */
export function evaluateProjectOrder(input: {
  planId: SubscriptionPlanId;
  used: number;
  subscriptionActive: boolean;
}): ProjectOrderDecision {
  if (!Number.isSafeInteger(input.used) || input.used < 0) {
    throw new Error("Le nombre de commandes de projets utilisées doit être un entier positif ou nul.");
  }
  const limit = getProjectOrderLimit(input.planId);
  const remainingBeforeOrder = Math.max(0, limit - input.used);
  if (!input.subscriptionActive) {
    return { allowed: false, limit, remainingBeforeOrder, reason: "subscription_inactive" };
  }
  if (remainingBeforeOrder === 0) {
    return { allowed: false, limit, remainingBeforeOrder, reason: "quota_exhausted" };
  }
  return {
    allowed: true,
    limit,
    remainingBeforeOrder,
    remainingAfterOrder: remainingBeforeOrder - 1,
  };
}
