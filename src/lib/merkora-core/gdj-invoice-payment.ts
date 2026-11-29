export type GdjInvoiceStatus = "unpaid" | "paid" | "void";

export interface GdjInvoicePaymentInput {
  invoiceTotalXof: number;
  availableGdj: number;
  quoteAccepted: boolean;
  invoiceStatus: GdjInvoiceStatus;
}

export type GdjInvoicePaymentEvaluation =
  | {
      status: "ready";
      invoiceTotalGdj: number;
      availableGdj: number;
      remainingGdj: number;
      shortfallGdj: 0;
      topUpXof: 0;
      surplusAfterTopUpGdj: number;
    }
  | {
      status: "insufficient_balance";
      invoiceTotalGdj: number;
      availableGdj: number;
      remainingGdj: 0;
      shortfallGdj: number;
      topUpXof: number;
      surplusAfterTopUpGdj: number;
    }
  | { status: "already_paid" }
  | { status: "blocked"; reason: "quote_not_accepted" | "invoice_not_payable" };

const GDJ_PER_XOF = 4;
const MIN_TOP_UP_XOF = 250;

/**
 * Evaluates an all-or-nothing invoice checkout in GDJ.
 * FCFA is used only to calculate the top-up needed to fund the wallet.
 */
export function evaluateGdjInvoicePayment(
  input: GdjInvoicePaymentInput,
): GdjInvoicePaymentEvaluation {
  if (!Number.isSafeInteger(input.invoiceTotalXof) || input.invoiceTotalXof <= 0) {
    throw new Error("Le montant de la facture doit être un entier FCFA strictement positif.");
  }
  if (!Number.isFinite(input.availableGdj) || input.availableGdj < 0 ||
      !Number.isSafeInteger(input.availableGdj * 2)) {
    throw new Error("Le solde GDJ disponible doit être positif ou nul, par pas de 0,5 GDJ.");
  }

  const invoiceTotalGdj = input.invoiceTotalXof * GDJ_PER_XOF;
  if (!Number.isSafeInteger(invoiceTotalGdj)) {
    throw new Error("Le montant converti de la facture dépasse la limite autorisée.");
  }

  if (input.invoiceStatus === "paid") return { status: "already_paid" };
  if (input.invoiceStatus !== "unpaid") {
    return { status: "blocked", reason: "invoice_not_payable" };
  }
  if (!input.quoteAccepted) {
    return { status: "blocked", reason: "quote_not_accepted" };
  }

  if (input.availableGdj >= invoiceTotalGdj) {
    return {
      status: "ready",
      invoiceTotalGdj,
      availableGdj: input.availableGdj,
      remainingGdj: input.availableGdj - invoiceTotalGdj,
      shortfallGdj: 0,
      topUpXof: 0,
      surplusAfterTopUpGdj: input.availableGdj - invoiceTotalGdj,
    };
  }

  const shortfallGdj = invoiceTotalGdj - input.availableGdj;
  const topUpXof = Math.max(MIN_TOP_UP_XOF, Math.ceil(shortfallGdj / GDJ_PER_XOF));
  const surplusAfterTopUpGdj = input.availableGdj + topUpXof * GDJ_PER_XOF - invoiceTotalGdj;

  if (!Number.isSafeInteger(topUpXof) || !Number.isSafeInteger(surplusAfterTopUpGdj * 2)) {
    throw new Error("Le complément de recharge dépasse la limite autorisée.");
  }

  return {
    status: "insufficient_balance",
    invoiceTotalGdj,
    availableGdj: input.availableGdj,
    remainingGdj: 0,
    shortfallGdj,
    topUpXof,
    surplusAfterTopUpGdj,
  };
}
