import { describe, expect, it } from "vitest";
import { evaluateGdjInvoicePayment } from "./gdj-invoice-payment";

describe("GDJ invoice payment", () => {
  it("pays a 50,000 FCFA invoice from a 300,000 GDJ wallet and keeps 100,000 GDJ", () => {
    expect(evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: 300000,
      quoteAccepted: true,
      invoiceStatus: "unpaid",
    })).toEqual({
      status: "ready",
      invoiceTotalGdj: 200000,
      availableGdj: 300000,
      remainingGdj: 100000,
      shortfallGdj: 0,
      topUpXof: 0,
      surplusAfterTopUpGdj: 100000,
    });
  });

  it("calculates only the missing top-up when the wallet is insufficient", () => {
    expect(evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: 100000,
      quoteAccepted: true,
      invoiceStatus: "unpaid",
    })).toEqual({
      status: "insufficient_balance",
      invoiceTotalGdj: 200000,
      availableGdj: 100000,
      remainingGdj: 0,
      shortfallGdj: 100000,
      topUpXof: 25000,
      surplusAfterTopUpGdj: 0,
    });
  });

  it("enforces the 250 FCFA minimum when the remaining shortfall is small", () => {
    const result = evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: 199999,
      quoteAccepted: true,
      invoiceStatus: "unpaid",
    });
    expect(result).toMatchObject({
      status: "insufficient_balance",
      shortfallGdj: 1,
      topUpXof: 250,
      surplusAfterTopUpGdj: 999,
    });
  });

  it("does not allow payment before the client accepts the exact quote", () => {
    expect(evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: 300000,
      quoteAccepted: false,
      invoiceStatus: "unpaid",
    })).toEqual({ status: "blocked", reason: "quote_not_accepted" });
  });

  it("does not charge a paid or void invoice a second time", () => {
    expect(evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: 300000,
      quoteAccepted: true,
      invoiceStatus: "paid",
    })).toEqual({ status: "already_paid" });

    expect(evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: 300000,
      quoteAccepted: true,
      invoiceStatus: "void",
    })).toEqual({ status: "blocked", reason: "invoice_not_payable" });
  });

  it("accepts half-GDJ wallet balances used by the append-only ledger", () => {
    expect(evaluateGdjInvoicePayment({
      invoiceTotalXof: 1,
      availableGdj: 0.5,
      quoteAccepted: true,
      invoiceStatus: "unpaid",
    })).toMatchObject({
      status: "insufficient_balance",
      invoiceTotalGdj: 4,
      shortfallGdj: 3.5,
      topUpXof: 250,
      surplusAfterTopUpGdj: 996.5,
    });
  });

  it("rejects invalid amounts rather than creating a negative or unsafe balance", () => {
    expect(() => evaluateGdjInvoicePayment({
      invoiceTotalXof: -1,
      availableGdj: 300000,
      quoteAccepted: true,
      invoiceStatus: "unpaid",
    })).toThrow(/montant/i);
    expect(() => evaluateGdjInvoicePayment({
      invoiceTotalXof: 50000,
      availableGdj: -1,
      quoteAccepted: true,
      invoiceStatus: "unpaid",
    })).toThrow(/solde/i);
  });
});
