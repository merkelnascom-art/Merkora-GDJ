import { describe, expect, it } from "vitest";
import {
  calculateTransferFeeGdj,
  calculateWalletBalance,
  createTransferEntries,
  gdjToHalfUnits,
  halfUnitsToGdj,
  type WalletLedgerEntry,
} from "./gdj-wallet";

const timestamp = "2026-11-29T09:00:00.000Z";

function entry(
  overrides: Partial<WalletLedgerEntry> & Pick<WalletLedgerEntry, "id" | "operationId" | "accountId" | "kind" | "amountHalfGdj">,
): WalletLedgerEntry {
  return { createdAt: timestamp, ...overrides };
}

describe("MerKora GDJ wallet ledger", () => {
  it("represents the 1.5 GDJ transfer fee exactly without floating-point storage", () => {
    expect(gdjToHalfUnits(1.5)).toBe(3);
    expect(halfUnitsToGdj(3)).toBe(1.5);
    expect(() => gdjToHalfUnits(0.1)).toThrow("Un montant GDJ doit être un multiple de 0,5.");
  });

  it("charges 1.5 GDJ for each completed tranche of 10 GDJ", () => {
    expect(calculateTransferFeeGdj(10)).toBe(1.5);
    expect(calculateTransferFeeGdj(15)).toBe(1.5);
    expect(calculateTransferFeeGdj(20)).toBe(3);
    expect(calculateTransferFeeGdj(25)).toBe(3);
    expect(calculateTransferFeeGdj(29)).toBe(3);
    expect(calculateTransferFeeGdj(30)).toBe(4.5);
    expect(calculateTransferFeeGdj(35)).toBe(4.5);
    expect(calculateTransferFeeGdj(50)).toBe(7.5);
    expect(() => calculateTransferFeeGdj(10.5)).toThrow("Les transferts doivent être exprimés en GDJ entiers.");
    expect(() => calculateTransferFeeGdj(9)).toThrow("Le transfert minimum est de 10 GDJ.");
    expect(() => calculateTransferFeeGdj(9.5)).toThrow("Les transferts doivent être exprimés en GDJ entiers.");
  });

  it("moves credits through available, reserved, spent and restored balances", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "e1", operationId: "credit-1", accountId: "A", kind: "credit", amountHalfGdj: 200 }),
      entry({ id: "e2", operationId: "reserve-1", accountId: "A", kind: "reserve", amountHalfGdj: 40, reservationId: "R1" }),
      entry({ id: "e3", operationId: "release-1", accountId: "A", kind: "release", amountHalfGdj: 10, reservationId: "R1" }),
      entry({ id: "e4", operationId: "spend-reserved-1", accountId: "A", kind: "spend_reserved", amountHalfGdj: 20, reservationId: "R1" }),
      entry({ id: "e5", operationId: "spend-1", accountId: "A", kind: "spend", amountHalfGdj: 20 }),
      entry({ id: "e6", operationId: "restore-1", accountId: "A", kind: "restore", amountHalfGdj: 8, reversesEntryId: "e5" }),
    ];

    expect(calculateWalletBalance(ledger, "A")).toEqual({
      availableGdj: 79,
      reservedGdj: 5,
      spentGdj: 16,
      creditedGdj: 100,
      receivedGdj: 0,
      transferredOutGdj: 0,
      transferFeesGdj: 0,
    });
  });

  it("credits the recipient with the exact transfer amount while the sender pays the fee separately", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "credit", operationId: "credit-1", accountId: "sender", kind: "credit", amountHalfGdj: 200 }),
    ];
    const transfer = createTransferEntries(ledger, {
      operationId: "transfer-1",
      senderAccountId: "sender",
      recipientAccountId: "recipient",
      amountGdj: 15,
      createdAt: timestamp,
    });
    const combined = [...ledger, ...transfer];

    expect(transfer).toHaveLength(2);
    expect(calculateWalletBalance(combined, "sender")).toMatchObject({
      availableGdj: 83.5,
      transferredOutGdj: 15,
      transferFeesGdj: 1.5,
    });
    expect(calculateWalletBalance(combined, "recipient")).toMatchObject({
      availableGdj: 15,
      receivedGdj: 15,
    });
  });

  it("rejects fractional transfer amounts until that rule is explicitly confirmed", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "credit", operationId: "credit-1", accountId: "sender", kind: "credit", amountHalfGdj: 40 }),
    ];
    expect(() => createTransferEntries(ledger, {
      operationId: "transfer-half",
      senderAccountId: "sender",
      recipientAccountId: "recipient",
      amountGdj: 10.5,
      createdAt: timestamp,
    })).toThrow("Les transferts doivent être exprimés en GDJ entiers.");
  });

  it("rejects a transfer when the sender cannot cover amount plus fee", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "credit", operationId: "credit-1", accountId: "sender", kind: "credit", amountHalfGdj: 22 }),
    ];
    expect(() => createTransferEntries(ledger, {
      operationId: "transfer-1",
      senderAccountId: "sender",
      recipientAccountId: "recipient",
      amountGdj: 10,
      createdAt: timestamp,
    })).toThrow("Solde GDJ insuffisant pour le montant et les frais.");
  });

  it("rejects duplicate operation IDs instead of allowing a second debit", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "credit", operationId: "credit-1", accountId: "sender", kind: "credit", amountHalfGdj: 200 }),
      entry({ id: "transfer-out", operationId: "transfer-1", accountId: "sender", kind: "transfer_out", amountHalfGdj: 23, transferAmountHalfGdj: 20, feeHalfGdj: 3 }),
    ];
    expect(() => createTransferEntries(ledger, {
      operationId: "transfer-1",
      senderAccountId: "sender",
      recipientAccountId: "recipient",
      amountGdj: 10,
      createdAt: timestamp,
    })).toThrow("Cette opération GDJ existe déjà.");
  });

  it("rejects any ledger sequence that would create a negative balance", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "spend", operationId: "spend-1", accountId: "A", kind: "spend", amountHalfGdj: 2 }),
    ];
    expect(() => calculateWalletBalance(ledger, "A")).toThrow("Le registre produirait un solde GDJ négatif.");
  });

  it("rejects transfer fees that do not match the completed-tranche rule", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "credit", operationId: "credit-1", accountId: "A", kind: "credit", amountHalfGdj: 200 }),
      entry({ id: "out", operationId: "transfer-1", accountId: "A", kind: "transfer_out", amountHalfGdj: 22, transferAmountHalfGdj: 20, feeHalfGdj: 2 }),
    ];
    expect(() => calculateWalletBalance(ledger, "A")).toThrow("Les frais du transfert ne respectent pas la règle GDJ.");
  });

  it("rejects fractional GDJ received through a transfer", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "in", operationId: "transfer-in-1", accountId: "B", kind: "transfer_in", amountHalfGdj: 21 }),
    ];
    expect(() => calculateWalletBalance(ledger, "B")).toThrow("Un transfert reçu doit être exprimé en GDJ entiers.");
  });

  it("rejects a generated transfer entry ID that already exists", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "transfer-1:sender", operationId: "other-operation", accountId: "sender", kind: "credit", amountHalfGdj: 200 }),
    ];
    expect(() => createTransferEntries(ledger, {
      operationId: "transfer-1",
      senderAccountId: "sender",
      recipientAccountId: "recipient",
      amountGdj: 10,
      createdAt: timestamp,
    })).toThrow("Identifiant d'écriture GDJ déjà utilisé.");
  });

  it("rejects ledger entries with invalid timestamps", () => {
    const ledger: WalletLedgerEntry[] = [
      entry({ id: "credit", operationId: "credit-1", accountId: "A", kind: "credit", amountHalfGdj: 10, createdAt: "not-a-date" }),
    ];
    expect(() => calculateWalletBalance(ledger, "A")).toThrow("Date d'écriture GDJ invalide.");
  });
});
