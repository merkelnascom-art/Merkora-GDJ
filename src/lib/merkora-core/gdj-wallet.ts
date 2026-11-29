export type WalletEntryKind = "credit" | "spend" | "reserve" | "release" | "spend_reserved" | "restore" | "transfer_out" | "transfer_in";

export interface WalletLedgerEntry {
  id: string;
  operationId: string;
  accountId: string;
  kind: WalletEntryKind;
  amountHalfGdj: number;
  createdAt: string;
  reservationId?: string;
  transferAmountHalfGdj?: number;
  feeHalfGdj?: number;
  reversesEntryId?: string;
}

export interface WalletBalance {
  availableGdj: number;
  reservedGdj: number;
  spentGdj: number;
  creditedGdj: number;
  receivedGdj: number;
  transferredOutGdj: number;
  transferFeesGdj: number;
}

export function gdjToHalfUnits(amountGdj: number): number {
  throw new Error("Not implemented");
}

export function halfUnitsToGdj(amountHalfGdj: number): number {
  throw new Error("Not implemented");
}

export function calculateTransferFeeGdj(amountGdj: number): number {
  throw new Error("Not implemented");
}

export function calculateWalletBalance(
  entries: readonly WalletLedgerEntry[],
  accountId: string,
): WalletBalance {
  throw new Error("Not implemented");
}

export function createTransferEntries(
  entries: readonly WalletLedgerEntry[],
  input: {
    operationId: string;
    senderAccountId: string;
    recipientAccountId: string;
    amountGdj: number;
    createdAt: string;
  },
): WalletLedgerEntry[] {
  throw new Error("Not implemented");
}
