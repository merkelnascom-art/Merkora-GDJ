import { describe, expect, it } from "vitest";
import {
  clearPendingWalletTransfer,
  confirmPendingWalletTransfer,
  readPendingWalletTransfer,
  savePendingWalletTransfer,
  type WalletTransferStorage,
} from "./pending-wallet-transfer";

function memoryStorage(): WalletTransferStorage {
  const values = new Map<string, string>();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); },
  };
}

const pending = {
  recipientWalletNumber: "GDJ-12345678",
  amountGdj: 20,
  idempotencyKey: "transfer-key-123",
  submitted: false,
  updatedAt: "2026-11-29T12:00:00.000Z",
};

describe("pending wallet transfer persistence", () => {
  it("survives a page reload with the same recipient, amount and idempotency key", () => {
    const storage = memoryStorage();
    savePendingWalletTransfer(storage, pending);
    expect(readPendingWalletTransfer(storage)).toEqual(pending);
  });

  it("marks an operation as submitted before the network request", () => {
    const storage = memoryStorage();
    savePendingWalletTransfer(storage, { ...pending, submitted: true });
    expect(readPendingWalletTransfer(storage)?.submitted).toBe(true);
  });

  it("does not allow a submitted operation to be cleared as an abandoned draft", () => {
    const storage = memoryStorage();
    savePendingWalletTransfer(storage, { ...pending, submitted: true });
    expect(clearPendingWalletTransfer(storage, pending.idempotencyKey)).toBe(false);
    expect(readPendingWalletTransfer(storage)?.idempotencyKey).toBe(pending.idempotencyKey);
  });

  it("clears a prepared draft only when its idempotency key matches", () => {
    const storage = memoryStorage();
    savePendingWalletTransfer(storage, pending);
    expect(clearPendingWalletTransfer(storage, "another-key-123")).toBe(false);
    expect(clearPendingWalletTransfer(storage, pending.idempotencyKey)).toBe(true);
    expect(readPendingWalletTransfer(storage)).toBeNull();
  });

  it("clears a submitted operation only after positive server confirmation", () => {
    const storage = memoryStorage();
    savePendingWalletTransfer(storage, { ...pending, submitted: true });
    expect(confirmPendingWalletTransfer(storage, "another-key-123")).toBe(false);
    expect(confirmPendingWalletTransfer(storage, pending.idempotencyKey)).toBe(true);
    expect(readPendingWalletTransfer(storage)).toBeNull();
  });

  it("rejects malformed or unsafe persisted operations", () => {
    const storage = memoryStorage();
    storage.setItem("merkora:wallet:pending-transfer:v1", JSON.stringify({ ...pending, amountGdj: 10.5 }));
    expect(readPendingWalletTransfer(storage)).toBeNull();
  });
});
