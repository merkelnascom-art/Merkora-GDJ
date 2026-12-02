import type { CustomerJourney } from "./journey-boundaries";

export type QuoteComplexity = "simple" | "standard" | "complex" | "very_complex";
export type QuoteCommercialMode = "packaged_product" | "custom_modular" | "standalone_service" | "external_costs";
export type QuoteCommercialRole = "package" | "module" | "stage" | "standalone_service" | "external_cost";

export const GDJ_PER_XOF = 4;

/** Converts an integer FCFA/XOF service amount to GDJ at the approved 4:1 rate. */
export function xofToGdj(amountXof: number): number {
  if (!Number.isSafeInteger(amountXof) || amountXof < 0) {
    throw new Error("Le montant XOF doit être un entier sûr positif ou nul.");
  }
  const amountGdj = amountXof * GDJ_PER_XOF;
  if (!Number.isSafeInteger(amountGdj)) {
    throw new Error("Le montant converti dépasse la capacité numérique autorisée.");
  }
  return amountGdj;
}
export type QuoteBillingTreatment = "included" | "billable" | "manual_review";
export type QuoteLineStatus = "included" | "priced" | "requires_review";

export interface QuoteTariffRule {
  id: string;
  domainIds?: readonly string[];
  moduleIds?: readonly string[];
  /** Administratively configured price in FCFA/XOF. */
  unitPriceXof: number;
  unitLabel?: string;
  complexityMultipliers?: Partial<Record<QuoteComplexity, number>>;
}

export interface QuoteScopeItem {
  id: string;
  /** Stable identity shared by the same capability across modules, preventing double billing. */
  billingKey?: string;
  label: string;
  domainId: string;
  capabilityId: string;
  moduleId?: string;
  billingTreatment: QuoteBillingTreatment;
  commercialRole: QuoteCommercialRole;
  tariffRuleId?: string;
  unitLabel?: string;
  quantity?: number;
  complexity?: QuoteComplexity;
}

export interface AutomaticQuoteInput {
  quoteId: string;
  journey: CustomerJourney;
  commercialMode: QuoteCommercialMode;
  tariffVersion: string;
  items: readonly QuoteScopeItem[];
  tariffRules: readonly QuoteTariffRule[];
  createdAt?: string;
}

export type QuoteReviewCode =
  | "manual_review_required"
  | "missing_tariff"
  | "ambiguous_tariff"
  | "tariff_scope_mismatch"
  | "invalid_tariff"
  | "invalid_quantity"
  | "missing_complexity_multiplier"
  | "duplicate_scope_item"
  | "amount_overflow"
  | "commercial_mode_conflict"
  | "missing_primary_line"
  | "multiple_primary_lines";

export interface QuoteReviewReason {
  itemId: string;
  code: QuoteReviewCode;
  message: string;
}

export interface AutomaticQuoteLine {
  itemId: string;
  label: string;
  domainId: string;
  capabilityId: string;
  moduleId?: string;
  commercialRole: QuoteCommercialRole;
  quantity: number;
  unitPriceXof: number;
  multiplier: number;
  amountXof: number;
  /** GDJ payable to MerKora; external costs are always zero in this field. */
  amountGdj: number;
  status: QuoteLineStatus;
  reason?: string;
  tariffRuleId?: string;
  unitLabel?: string;
}

export interface AutomaticQuote {
  quoteId: string;
  journey: CustomerJourney;
  commercialMode: QuoteCommercialMode;
  currency: "XOF";
  tariffVersion: string;
  status: "ready" | "provisional";
  customerCanAccept: boolean;
  /** MerKora service subtotal; external provider costs are excluded. */
  totalXof: number;
  totalGdj: number;
  externalCostsXof: number;
  /** Customer-facing XOF total including separately itemized external costs. */
  customerTotalXof: number;
  /** Entire invoice payable from the GDJ wallet, including external costs. */
  customerTotalGdj: number;
  lines: AutomaticQuoteLine[];
  reviewReasons: QuoteReviewReason[];
  createdAt: string;
  expiresAt: string;
  validityDays: 15;
  subscriptionCoverage?: {
    planId: string;
    projectOrderLimit: number;
    projectOrdersUsed: number;
    projectCreationCreditXof: number;
    coveredLineCount: number;
  };
}

function review(
  item: QuoteScopeItem,
  code: QuoteReviewCode,
  message: string,
): QuoteReviewReason {
  return { itemId: item.id, code, message };
}

/**
 * Central PCTD calculation.
 *
 * The engine never invents prices: every billable item must reference exactly
 * one administratively configured tariff rule. Included items are not charged,
 * shared billing keys are charged at most once, and uncertain items keep the
 * quote provisional instead of being silently priced.
 */
export function buildAutomaticQuote(input: AutomaticQuoteInput): AutomaticQuote {
  const lines: AutomaticQuoteLine[] = [];
  const reviewReasons: QuoteReviewReason[] = [];
  const seenItemIds = new Set<string>();
  const seenBillingKeys = new Set<string>();
  let totalXof = 0;
  let externalCostsXof = 0;

  const primaryRoleByMode: Record<QuoteCommercialMode, QuoteCommercialRole> = {
    packaged_product: "package",
    custom_modular: "module",
    standalone_service: "standalone_service",
    external_costs: "external_cost",
  };
  const allowedRolesByMode: Record<QuoteCommercialMode, readonly QuoteCommercialRole[]> = {
    packaged_product: ["package", "module", "stage", "external_cost", "standalone_service"],
    custom_modular: ["module", "stage", "external_cost", "standalone_service"],
    standalone_service: ["standalone_service", "external_cost"],
    external_costs: ["external_cost"],
  };
  const billableRolesByMode: Record<QuoteCommercialMode, readonly QuoteCommercialRole[]> = {
    packaged_product: ["package", "external_cost", "standalone_service"],
    custom_modular: ["module", "external_cost", "standalone_service"],
    standalone_service: ["standalone_service", "external_cost"],
    external_costs: ["external_cost"],
  };
  const primaryRole = primaryRoleByMode[input.commercialMode];
  const primaryItems = input.items.filter((item) =>
    item.commercialRole === primaryRole && item.billingTreatment === "billable"
  );
  if (primaryItems.length === 0) {
    reviewReasons.push({
      itemId: "__quote__",
      code: "missing_primary_line",
      message: "Le mode commercial choisi exige au moins une ligne principale facturable.",
    });
  }
  if (input.commercialMode === "packaged_product" && primaryItems.length > 1) {
    reviewReasons.push({
      itemId: "__quote__",
      code: "multiple_primary_lines",
      message: "Un produit packagé doit porter un seul prix global. Les étapes et modules restent inclus.",
    });
  }

  for (const item of input.items) {
    if (seenItemIds.has(item.id)) {
      reviewReasons.push(review(item, "duplicate_scope_item", "Cet élément apparaît plusieurs fois dans le dossier. Vérification nécessaire."));
      lines.push({
        itemId: item.id,
        label: item.label,
        domainId: item.domainId,
        capabilityId: item.capabilityId,
        moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: 0,
        unitPriceXof: 0,
        multiplier: 1,
        amountXof: 0,
        amountGdj: 0,
        status: "requires_review",
        reason: "Élément dupliqué dans le périmètre.",
      });
      continue;
    }
    seenItemIds.add(item.id);

    const billingKey = `${item.commercialRole}:${item.billingKey ?? item.id}`;
    if (seenBillingKeys.has(billingKey)) {
      lines.push({
        itemId: item.id,
        label: item.label,
        domainId: item.domainId,
        capabilityId: item.capabilityId,
        moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: 0,
        unitPriceXof: 0,
        multiplier: 1,
        amountXof: 0,
        amountGdj: 0,
        status: "included",
        reason: "Cette capacité est déjà prise en compte dans une autre ligne du devis.",
      });
      continue;
    }
    seenBillingKeys.add(billingKey);

    const allowedRoles = allowedRolesByMode[input.commercialMode];
    const billableRoles = billableRolesByMode[input.commercialMode];
    if (
      !allowedRoles ||
      !allowedRoles.includes(item.commercialRole) ||
      (item.billingTreatment === "billable" && !billableRoles.includes(item.commercialRole))
    ) {
      reviewReasons.push(review(
        item,
        "commercial_mode_conflict",
        "Cette ligne ne correspond pas au mode commercial choisi. Un prix global, des étapes et des modules ne peuvent pas être cumulés."
      ));
      lines.push({
        itemId: item.id,
        label: item.label,
        domainId: item.domainId,
        capabilityId: item.capabilityId,
        moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: item.quantity ?? 1,
        unitPriceXof: 0,
        multiplier: 1,
        amountXof: 0,
        amountGdj: 0,
        status: "requires_review",
        reason: "Mode commercial incompatible.",
        tariffRuleId: item.tariffRuleId,
      });
      continue;
    }

    if (
      input.commercialMode === "packaged_product" &&
      primaryItems.length > 1 &&
      item.commercialRole === "package" &&
      item.billingTreatment === "billable"
    ) {
      lines.push({
        itemId: item.id,
        label: item.label,
        domainId: item.domainId,
        capabilityId: item.capabilityId,
        moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: item.quantity ?? 1,
        unitPriceXof: 0,
        multiplier: 1,
        amountXof: 0,
        amountGdj: 0,
        status: "requires_review",
        reason: "Plusieurs prix globaux ont été fournis pour un seul produit packagé.",
        tariffRuleId: item.tariffRuleId,
      });
      continue;
    }

    if (item.billingTreatment === "included") {
      lines.push({
        itemId: item.id,
        label: item.label,
        domainId: item.domainId,
        capabilityId: item.capabilityId,
        moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: 1,
        unitPriceXof: 0,
        multiplier: 1,
        amountXof: 0,
        amountGdj: 0,
        status: "included",
        reason: "Inclus dans le périmètre validé.",
        unitLabel: item.unitLabel,
      });
      continue;
    }

    if (item.billingTreatment === "manual_review") {
      reviewReasons.push(review(item, "manual_review_required", "Cet élément nécessite une vérification avant de fixer son prix."));
      lines.push({
        itemId: item.id,
        label: item.label,
        domainId: item.domainId,
        capabilityId: item.capabilityId,
        moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: item.quantity ?? 1,
        unitPriceXof: 0,
        multiplier: 1,
        amountXof: 0,
        amountGdj: 0,
        status: "requires_review",
        reason: "Évaluation complémentaire nécessaire.",
      });
      continue;
    }

    const matchingRules = input.tariffRules.filter((rule) => rule.id === item.tariffRuleId);
    if (matchingRules.length === 0) {
      reviewReasons.push(review(item, "missing_tariff", "Aucun tarif administré ne correspond à cette prestation."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: item.quantity ?? 1, unitPriceXof: 0, multiplier: 1, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Tarif non configuré.", tariffRuleId: item.tariffRuleId,
      });
      continue;
    }
    if (matchingRules.length > 1) {
      reviewReasons.push(review(item, "ambiguous_tariff", "Plusieurs règles tarifaires portent le même identifiant."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: item.quantity ?? 1, unitPriceXof: 0, multiplier: 1, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Règle tarifaire ambiguë.", tariffRuleId: item.tariffRuleId,
      });
      continue;
    }

    const rule = matchingRules[0];
    const domainMatches = !rule.domainIds || rule.domainIds.includes(item.domainId);
    const moduleMatches = !rule.moduleIds || (item.moduleId !== undefined && rule.moduleIds.includes(item.moduleId));
    if (!domainMatches || !moduleMatches) {
      reviewReasons.push(review(item, "tariff_scope_mismatch", "La règle tarifaire ne correspond pas au domaine ou au module sélectionné."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: item.quantity ?? 1, unitPriceXof: 0, multiplier: 1, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Périmètre du tarif incompatible.", tariffRuleId: rule.id,
      });
      continue;
    }

    const quantity = item.quantity ?? 1;
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      reviewReasons.push(review(item, "invalid_quantity", "La quantité doit être un nombre entier positif."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity: 0, unitPriceXof: 0, multiplier: 1, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Quantité à vérifier.", tariffRuleId: rule.id,
      });
      continue;
    }

    if (!Number.isSafeInteger(rule.unitPriceXof) || rule.unitPriceXof < 0) {
      reviewReasons.push(review(item, "invalid_tariff", "Le prix de référence doit être un montant FCFA entier et positif ou nul."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity, unitPriceXof: 0, multiplier: 1, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Prix de référence invalide.", tariffRuleId: rule.id,
      });
      continue;
    }

    const complexity = item.complexity ?? "standard";
    const multiplier = rule.complexityMultipliers?.[complexity] ?? (complexity === "standard" ? 1 : undefined);
    if (multiplier === undefined || !Number.isFinite(multiplier) || multiplier <= 0) {
      reviewReasons.push(review(item, "missing_complexity_multiplier", "Le niveau de complexité n'a pas de coefficient tarifaire configuré."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity, unitPriceXof: rule.unitPriceXof, multiplier: 1, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Coefficient de complexité manquant.", tariffRuleId: rule.id,
      });
      continue;
    }

    const amountXof = Math.round(rule.unitPriceXof * quantity * multiplier);
    const nextTotalXof = item.commercialRole === "external_cost" ? totalXof : totalXof + amountXof;
    const nextExternalCostsXof = item.commercialRole === "external_cost" ? externalCostsXof + amountXof : externalCostsXof;
    const amountGdj = item.commercialRole === "external_cost" ? 0 : amountXof * GDJ_PER_XOF;
    const nextTotalGdj = nextTotalXof * GDJ_PER_XOF;
    if (
      !Number.isSafeInteger(amountXof) || amountXof < 0 ||
      !Number.isSafeInteger(nextTotalXof) ||
      !Number.isSafeInteger(nextExternalCostsXof) ||
      !Number.isSafeInteger(amountGdj) ||
      !Number.isSafeInteger(nextTotalGdj) ||
      !Number.isSafeInteger(nextTotalXof + nextExternalCostsXof)
    ) {
      reviewReasons.push(review(item, "amount_overflow", "Le montant calculé dépasse les limites de calcul autorisées."));
      lines.push({
        itemId: item.id, label: item.label, domainId: item.domainId, capabilityId: item.capabilityId, moduleId: item.moduleId,
        commercialRole: item.commercialRole,
        quantity, unitPriceXof: rule.unitPriceXof, multiplier, amountXof: 0,
        amountGdj: 0,
        status: "requires_review", reason: "Montant à vérifier.", tariffRuleId: rule.id,
      });
      continue;
    }

    totalXof = nextTotalXof;
    externalCostsXof = nextExternalCostsXof;
    lines.push({
      itemId: item.id,
      label: item.label,
      domainId: item.domainId,
        capabilityId: item.capabilityId,
      moduleId: item.moduleId,
      commercialRole: item.commercialRole,
      quantity,
      unitPriceXof: rule.unitPriceXof,
      multiplier,
      amountXof,
      amountGdj,
      status: "priced",
      tariffRuleId: rule.id,
      unitLabel: rule.unitLabel ?? item.unitLabel,
    });
  }

  const requiresPositiveProjectService =
    input.commercialMode === "custom_modular" || input.commercialMode === "packaged_product";
  const hasPositiveServiceLine = lines.some((line) =>
    line.status === "priced" && line.commercialRole !== "external_cost" && line.amountXof > 0
  );
  if (requiresPositiveProjectService && !hasPositiveServiceLine &&
      !reviewReasons.some((reason) => reason.code === "missing_primary_line")) {
    reviewReasons.push({
      itemId: "__quote__",
      code: "missing_primary_line",
      message: "Un devis de projet doit contenir au moins une prestation MerKora facturable à un montant strictement positif. Aucun devis à zéro ne peut être accepté.",
    });
  }

  const ready = reviewReasons.length === 0;
  const createdAt = input.createdAt ?? new Date().toISOString();
  const createdAtMs = Date.parse(createdAt);
  if (Number.isNaN(createdAtMs)) throw new Error("La date de création du devis est invalide.");
  const validityDays = 15 as const;
  const expiresAt = new Date(createdAtMs + validityDays * 24 * 60 * 60 * 1000).toISOString();
  return {
    quoteId: input.quoteId,
    journey: input.journey,
    commercialMode: input.commercialMode,
    currency: "XOF",
    tariffVersion: input.tariffVersion,
    status: ready ? "ready" : "provisional",
    customerCanAccept: ready,
    totalXof,
    totalGdj: xofToGdj(totalXof),
    externalCostsXof,
    customerTotalXof: totalXof + externalCostsXof,
    customerTotalGdj: xofToGdj(totalXof + externalCostsXof),
    lines,
    reviewReasons,
    createdAt,
    expiresAt,
    validityDays,
  };
}
