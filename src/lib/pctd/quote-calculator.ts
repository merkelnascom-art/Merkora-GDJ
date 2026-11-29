export type QuoteMode = "packaged" | "modular" | "standalone";
export type Complexity = "simple" | "standard" | "complex" | "very_complex";
export type TariffBillingMode = "fixed" | "variable" | "included" | "manual_review";

export type QuoteTariff = {
  ruleKey: string;
  label: string;
  billingMode: TariffBillingMode;
  unitPriceXof: number;
  unitLabel: string;
  complexityMultipliers: Partial<Record<Complexity, number>>;
};

export type QuoteLineInput = {
  tariff: QuoteTariff;
  quantity: number;
  complexity: Complexity;
  /** Informational allocation only; never added to the customer total. */
  internalStage?: boolean;
};

export type QuoteCalculationInput = {
  mode: QuoteMode;
  lines: QuoteLineInput[];
  externalCostsXof?: number;
};

export type QuoteCalculation = {
  mode: QuoteMode;
  status: "ready" | "provisional";
  serviceSubtotalXof: number;
  externalCostsXof: number;
  customerTotalXof: number;
  serviceSubtotalGdj: number;
  lines: Array<{
    ruleKey: string;
    label: string;
    quantity: number;
    unitPriceXof: number;
    multiplier: number;
    amountXof: number | null;
    included: boolean;
    informationalOnly: boolean;
    manualReview: boolean;
  }>;
  reviewReasons: string[];
  validityDays: 15;
};

function assertMoney(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} doit être un montant entier positif ou nul.`);
}

export function calculatePctdQuote(input: QuoteCalculationInput): QuoteCalculation {
  if (!["packaged", "modular", "standalone"].includes(input.mode)) {
    throw new Error("Mode commercial PCTD invalide.");
  }
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new Error("Un devis doit contenir au moins une ligne tarifaire.");
  }
  const externalCostsXof = input.externalCostsXof ?? 0;
  assertMoney(externalCostsXof, "Les coûts externes");

  const billable = input.lines.filter((line) => !line.internalStage);
  const informational = input.lines.filter((line) => line.internalStage);
  if (input.mode === "packaged" && billable.length !== 1) {
    throw new Error("Un produit packagé doit avoir une seule ligne principale facturable.");
  }
  if (input.mode === "standalone" && billable.length !== 1) {
    throw new Error("Une prestation autonome doit avoir une seule ligne facturable.");
  }
  if (input.mode === "modular" && billable.length === 0) {
    throw new Error("Un projet modulaire doit contenir au moins un module facturable.");
  }

  const reviewReasons: string[] = [];
  let serviceSubtotalXof = 0;
  const lines = input.lines.map((line) => {
    const { tariff } = line;
    if (!tariff.ruleKey.trim() || !tariff.label.trim() || !tariff.unitLabel.trim()) {
      throw new Error("Chaque ligne doit référencer un tarif officiel complet.");
    }
    assertMoney(tariff.unitPriceXof, `Le tarif ${tariff.ruleKey}`);
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      throw new Error(`La quantité de ${tariff.ruleKey} doit être un entier supérieur à zéro.`);
    }
    const multiplier = tariff.complexityMultipliers[line.complexity] ?? 1;
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      throw new Error(`Le coefficient de complexité de ${tariff.ruleKey} est invalide.`);
    }
    const included = tariff.billingMode === "included";
    const manualReview = tariff.billingMode === "manual_review";
    const informationalOnly = Boolean(line.internalStage);
    let amountXof: number | null = included ? 0 : null;

    if (manualReview && !informationalOnly) {
      reviewReasons.push(`Tarif « ${tariff.label} » exige une étude humaine.`);
    } else if (!manualReview) {
      amountXof = included ? 0 : Math.round(tariff.unitPriceXof * line.quantity * multiplier);
      assertMoney(amountXof, `Le montant de ${tariff.ruleKey}`);
      if (!informationalOnly) serviceSubtotalXof += amountXof;
    } else {
      amountXof = null;
    }

    return {
      ruleKey: tariff.ruleKey,
      label: tariff.label,
      quantity: line.quantity,
      unitPriceXof: tariff.unitPriceXof,
      multiplier,
      amountXof,
      included,
      informationalOnly,
      manualReview,
    };
  });

  assertMoney(serviceSubtotalXof, "Le sous-total des prestations");
  const customerTotalXof = serviceSubtotalXof + externalCostsXof;
  assertMoney(customerTotalXof, "Le total client");
  const serviceSubtotalGdj = serviceSubtotalXof * 4;
  assertMoney(serviceSubtotalGdj, "La conversion GDJ");

  return {
    mode: input.mode,
    status: reviewReasons.length ? "provisional" : "ready",
    serviceSubtotalXof,
    externalCostsXof,
    customerTotalXof,
    serviceSubtotalGdj,
    lines,
    reviewReasons,
    validityDays: 15,
  };
}
