import { describe, expect, it } from "vitest";
import {
  buildWalletTopUpRequest,
  canApproveWalletTopUp,
  type WalletTopUpRequest,
} from "./wallet-top-up";

const input = {
  requestId: "topup-req-0001",
  walletNumber: "GDJ-1234567890",
  paymentMethod: "celtiis" as const,
  amountXof: 500,
  externalReference: "CELTIIS-REF-2026-001",
  proofObjectPath: null,
  createdAt: "2026-11-29T10:00:00.000Z",
};

describe("manual GDJ wallet top-ups", () => {
  it("converts FCFA to GDJ at the official 4:1 rate", () => {
    const request = buildWalletTopUpRequest(input);
    expect(request).toMatchObject({
      amountXof: 500,
      amountGdj: 2000,
      paymentMethod: "celtiis",
      status: "pending_review",
    });
  });

  it("accepts a screenshot proof when the customer has no transaction reference", () => {
    const request = buildWalletTopUpRequest({
      ...input,
      externalReference: null,
      proofObjectPath: "wallet-topups/user-1/request-1/receipt.jpg",
    });
    expect(request.externalReference).toBeNull();
    expect(request.proofObjectPath).toContain("receipt.jpg");
  });

  it("requires at least 250 FCFA and a reference or proof", () => {
    expect(() => buildWalletTopUpRequest({ ...input, amountXof: 200 })).toThrow(/250 FCFA/);
    expect(() => buildWalletTopUpRequest({
      ...input, externalReference: null, proofObjectPath: null,
    })).toThrow(/référence.*preuve/i);
  });

  it("rejects unsafe amounts and malformed identifiers", () => {
    expect(() => buildWalletTopUpRequest({ ...input, amountXof: Number.MAX_SAFE_INTEGER })).toThrow();
    expect(() => buildWalletTopUpRequest({ ...input, requestId: " " })).toThrow();
    expect(() => buildWalletTopUpRequest({ ...input, walletNumber: "x" })).toThrow();
  });

  it("allows only pending requests to be approved", () => {
    const pending = buildWalletTopUpRequest(input);
    expect(canApproveWalletTopUp(pending)).toBe(true);
    const approved: WalletTopUpRequest = { ...pending, status: "approved" };
    expect(canApproveWalletTopUp(approved)).toBe(false);
  });

  it("creates a stable idempotency key for one manual credit", () => {
    const request = buildWalletTopUpRequest(input);
    expect(request.creditIdempotencyKey).toBe("wallet-topup:topup-req-0001");
  });
});
