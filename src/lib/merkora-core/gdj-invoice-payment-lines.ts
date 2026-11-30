export type GdjInvoiceQuoteLine = {
  itemId: string;
  label: string;
  amountXof: number;
  amountGdj: number;
  status: "included" | "priced" | "requires_review";
  tariffRuleId?: string;
};

export type GdjInvoicePaymentLine = {
  lineIndex: number;
  quoteLineId: string;
  label: string;
  tariffRuleId: string;
  amountXof: number;
  amountGdj: number;
};

export type GdjInvoicePaymentLinesInput = {
  invoiceTotalXof: number;
  merKoraTotalXof: number;
  externalCostsXof: number;
  customerTotalXof: number;
  customerTotalGdj: number;
  lines: readonly GdjInvoiceQuoteLine[];
};

/**
 * Validates the immutable accepted quote snapshot and returns one payment unit
 * per priced MerKora prestation. Provider operating costs are never billable.
 * The database RPC repeats these checks before recording the wallet debits.
 */
export function buildGdjInvoicePaymentLines(
  input: GdjInvoicePaymentLinesInput,
): GdjInvoicePaymentLine[] {
  const amounts = [
    input.invoiceTotalXof,
    input.merKoraTotalXof,
    input.externalCostsXof,
    input.customerTotalXof,
    input.customerTotalGdj,
  ];
  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
    throw new Error("Les montants de la facture doivent être des entiers positifs ou nuls.");
  }
  if (input.invoiceTotalXof <= 0) throw new Error("La facture doit être strictement positive.");
  if (input.externalCostsXof !== 0) {
    throw new Error("Les coûts fournisseurs restent internes à MerKora et ne sont pas facturés au client.");
  }
  if (input.customerTotalXof !== input.merKoraTotalXof ||
      input.invoiceTotalXof !== input.customerTotalXof ||
      input.customerTotalGdj !== input.customerTotalXof * 4) {
    throw new Error("Le total de la facture ne correspond pas au snapshot accepté en FCFA et GDJ.");
  }
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    throw new Error("Le devis accepté ne contient aucune prestation.");
  }

  const seen = new Set<string>();
  const paymentLines: GdjInvoicePaymentLine[] = [];
  for (const line of input.lines) {
    if (!line.itemId.trim() || seen.has(line.itemId)) {
      throw new Error("Une prestation est vide ou dupliquée dans le devis accepté.");
    }
    seen.add(line.itemId);
    if (line.status === "included") {
      if (line.amountXof !== 0 || line.amountGdj !== 0) {
        throw new Error("Une prestation incluse ne peut pas être débitée.");
      }
      continue;
    }
    if (line.status !== "priced") {
      throw new Error("Le devis contient une prestation à vérifier ; le paiement est bloqué.");
    }
    if (!line.tariffRuleId?.trim() ||
        !Number.isSafeInteger(line.amountXof) || line.amountXof <= 0 ||
        line.amountGdj !== line.amountXof * 4) {
      throw new Error("Une prestation tarifée ne possède pas de tarif ou de montant GDJ valide.");
    }
    paymentLines.push({
      lineIndex: paymentLines.length + 1,
      quoteLineId: line.itemId,
      label: line.label,
      tariffRuleId: line.tariffRuleId,
      amountXof: line.amountXof,
      amountGdj: line.amountGdj,
    });
  }

  const sumXof = paymentLines.reduce((sum, line) => sum + line.amountXof, 0);
  const sumGdj = paymentLines.reduce((sum, line) => sum + line.amountGdj, 0);
  if (paymentLines.length === 0 || sumXof !== input.invoiceTotalXof || sumGdj !== input.customerTotalGdj) {
    throw new Error("La somme des prestations ne correspond pas au total de la facture.");
  }
  return paymentLines;
}
