export type WalletTopUpPaymentMethod = "celtiis" | "mtn";
export type WalletTopUpStatus = "pending_review" | "approved" | "rejected";

export interface WalletTopUpInput {
  requestId: string;
  walletNumber: string;
  paymentMethod: WalletTopUpPaymentMethod;
  amountXof: number;
  externalReference: string | null;
  proofObjectPath: string | null;
  createdAt: string;
}

export interface WalletTopUpRequest {
  requestId: string;
  walletNumber: string;
  paymentMethod: WalletTopUpPaymentMethod;
  amountXof: number;
  amountGdj: number;
  externalReference: string | null;
  proofObjectPath: string | null;
  status: WalletTopUpStatus;
  creditIdempotencyKey: string;
  createdAt: string;
}

function requiredText(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} est obligatoire.`);
  return normalized;
}

/** Creates a pending manual top-up request; this function never credits a wallet. */
export function buildWalletTopUpRequest(input: WalletTopUpInput): WalletTopUpRequest {
  const requestId = requiredText(input.requestId, "L'identifiant de recharge");
  const walletNumber = requiredText(input.walletNumber, "Le numéro du portefeuille");
  if (requestId.length < 8 || requestId.length > 160) {
    throw new Error("L'identifiant de recharge doit contenir entre 8 et 160 caractères.");
  }
  if (walletNumber.length < 8 || walletNumber.length > 64) {
    throw new Error("Le numéro de portefeuille est invalide.");
  }
  if (input.paymentMethod !== "celtiis" && input.paymentMethod !== "mtn") {
    throw new Error("Le moyen de paiement doit être Celtiis ou MTN.");
  }
  if (!Number.isSafeInteger(input.amountXof) || input.amountXof < 250) {
    throw new Error("Une recharge doit être d'au moins 250 FCFA.");
  }
  const amountGdj = input.amountXof * 4;
  if (!Number.isSafeInteger(amountGdj) || amountGdj > 4_500_000_000_000_000) {
    throw new Error("Le montant converti en GDJ dépasse la capacité autorisée.");
  }

  const externalReference = input.externalReference?.trim() || null;
  const proofObjectPath = input.proofObjectPath?.trim() || null;
  if (!externalReference && !proofObjectPath) {
    throw new Error("Une référence de transaction ou une preuve de paiement est obligatoire.");
  }
  if (externalReference && externalReference.length > 200) {
    throw new Error("La référence de paiement est trop longue.");
  }
  if (proofObjectPath && (proofObjectPath.length > 500 || proofObjectPath.startsWith("/") || proofObjectPath.includes(".."))) {
    throw new Error("Le chemin de la preuve de paiement est invalide.");
  }
  if (!Number.isFinite(Date.parse(input.createdAt))) {
    throw new Error("La date de demande de recharge est invalide.");
  }

  return {
    requestId,
    walletNumber: walletNumber.toUpperCase(),
    paymentMethod: input.paymentMethod,
    amountXof: input.amountXof,
    amountGdj,
    externalReference,
    proofObjectPath,
    status: "pending_review",
    creditIdempotencyKey: `wallet-topup:${requestId}`,
    createdAt: new Date(input.createdAt).toISOString(),
  };
}

/** A request can be approved only once; all actual credits still happen server-side. */
export function canApproveWalletTopUp(request: Pick<WalletTopUpRequest, "status">): boolean {
  return request.status === "pending_review";
}
