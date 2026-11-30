export type SubscriptionPlanId = "decouverte" | "essentiel" | "createur" | "organisation";
export type SubscriptionPeriod = "monthly" | "yearly";

export type SubscriptionPlan = {
  id: SubscriptionPlanId;
  label: string;
  priceXof: { monthly: number; yearly: number };
  gdjEquivalentMonthly: number;
  initialBonusGdj: number;
  renewalBaseGdj: number;
  renewalLoyaltyGdj: number;
  activeProjects: number | null;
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
    activeProjects: 1, users: 1, prototypesPerProject: 1, workspaces: 1, invitedClients: 0,
    organizationGraceDays: 0, graceDays: 0, autoRenewDefault: false,
  },
  essentiel: {
    id: "essentiel", label: "Essentiel", priceXof: { monthly: 2500, yearly: 25000 },
    gdjEquivalentMonthly: 10000, initialBonusGdj: 5000, renewalBaseGdj: 5000, renewalLoyaltyGdj: 2500,
    activeProjects: 3, users: 1, prototypesPerProject: 2, workspaces: 1, invitedClients: 3,
    organizationGraceDays: 0, graceDays: 15, autoRenewDefault: false,
  },
  createur: {
    id: "createur", label: "Créateur", priceXof: { monthly: 7500, yearly: 75000 },
    gdjEquivalentMonthly: 30000, initialBonusGdj: 15000, renewalBaseGdj: 15000, renewalLoyaltyGdj: 7500,
    activeProjects: 6, users: 4, prototypesPerProject: 5, workspaces: 3, invitedClients: 5,
    organizationGraceDays: 0, graceDays: 15, autoRenewDefault: false,
  },
  organisation: {
    id: "organisation", label: "Organisation", priceXof: { monthly: 20000, yearly: 200000 },
    gdjEquivalentMonthly: 80000, initialBonusGdj: 40000, renewalBaseGdj: 40000, renewalLoyaltyGdj: 20000,
    activeProjects: 10, users: null, prototypesPerProject: 5, workspaces: null, invitedClients: null,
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
