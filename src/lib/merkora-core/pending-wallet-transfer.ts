export type PendingWalletTransfer = {
  recipientWalletNumber: string;
  amountGdj: number;
  idempotencyKey: string;
  submitted: boolean;
  updatedAt: string;
};

export interface WalletTransferStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY = "merkora:wallet:pending-transfer:v1";

function isPendingTransfer(value: unknown): value is PendingWalletTransfer {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.recipientWalletNumber === "string"
    && item.recipientWalletNumber.trim().length >= 8
    && item.recipientWalletNumber.trim().length <= 64
    && typeof item.amountGdj === "number"
    && Number.isSafeInteger(item.amountGdj)
    && item.amountGdj >= 10
    && typeof item.idempotencyKey === "string"
    && item.idempotencyKey.trim().length >= 8
    && item.idempotencyKey.trim().length <= 160
    && typeof item.submitted === "boolean"
    && typeof item.updatedAt === "string"
    && Number.isFinite(Date.parse(item.updatedAt));
}

export function readPendingWalletTransfer(storage: WalletTransferStorage): PendingWalletTransfer | null {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isPendingTransfer(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Persist the same idempotency key before any transfer request can reach the server. */
export function savePendingWalletTransfer(
  storage: WalletTransferStorage,
  transfer: PendingWalletTransfer,
): void {
  if (!isPendingTransfer(transfer)) throw new Error("Opération de transfert GDJ invalide.");
  storage.setItem(STORAGE_KEY, JSON.stringify(transfer));
}

/** Only clear the operation that the caller has positively resolved. */
export function clearPendingWalletTransfer(
  storage: WalletTransferStorage,
  idempotencyKey: string,
): boolean {
  const current = readPendingWalletTransfer(storage);
  if (!current || current.idempotencyKey !== idempotencyKey || current.submitted) return false;
  storage.removeItem(STORAGE_KEY);
  return true;
}

/** Clear after the server has positively confirmed this exact transfer. */
export function confirmPendingWalletTransfer(
  storage: WalletTransferStorage,
  idempotencyKey: string,
): boolean {
  const current = readPendingWalletTransfer(storage);
  if (!current || current.idempotencyKey !== idempotencyKey) return false;
  storage.removeItem(STORAGE_KEY);
  return true;
}
