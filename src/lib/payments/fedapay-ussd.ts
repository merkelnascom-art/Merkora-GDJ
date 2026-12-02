/** Builds the FedaPay merchant USSD string using an XOF amount. */
export function buildFedaPayMerchantUssdCode(amountXof: number): string {
  if (!Number.isSafeInteger(amountXof) || amountXof < 250 || amountXof > 1_000_000_000) {
    throw new Error("Le montant USSD doit être un entier en FCFA, compris entre 250 et 1 000 000 000.");
  }
  return `*601*14*51251*${amountXof}#`;
}
