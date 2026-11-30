import { describe, expect, it } from "vitest";
import { buildGdjInvoicePaymentLines } from "./gdj-invoice-payment-lines";

const quote = {
  invoiceTotalXof: 15000,
  merKoraTotalXof: 15000,
  externalCostsXof: 0,
  customerTotalXof: 15000,
  customerTotalGdj: 60000,
  lines: [
    { itemId: "WEB-001", label: "Site vitrine", amountXof: 10000, amountGdj: 40000, status: "priced" as const, tariffRuleId: "rule-web" },
    { itemId: "INT-005", label: "Export PDF / Excel", amountXof: 5000, amountGdj: 20000, status: "priced" as const, tariffRuleId: "rule-export" },
    { itemId: "DSN-001", label: "Identité visuelle incluse", amountXof: 0, amountGdj: 0, status: "included" as const },
  ],
};

describe("GDJ invoice line payments", () => {
  it("splits an accepted invoice into individually priced prestation debits", () => {
    expect(buildGdjInvoicePaymentLines(quote)).toEqual([
      { lineIndex: 1, quoteLineId: "WEB-001", label: "Site vitrine", tariffRuleId: "rule-web", amountXof: 10000, amountGdj: 40000 },
      { lineIndex: 2, quoteLineId: "INT-005", label: "Export PDF / Excel", tariffRuleId: "rule-export", amountXof: 5000, amountGdj: 20000 },
    ]);
  });

  it("never passes through supplier operating costs", () => {
    expect(() => buildGdjInvoicePaymentLines({ ...quote, externalCostsXof: 500, customerTotalXof: 15500, customerTotalGdj: 62000, invoiceTotalXof: 15500 }))
      .toThrow(/coûts fournisseurs/i);
  });

  it("blocks unresolved, untariffed, duplicated or inconsistent lines", () => {
    expect(() => buildGdjInvoicePaymentLines({ ...quote, lines: [...quote.lines, { itemId: "X", label: "À vérifier", amountXof: 0, amountGdj: 0, status: "requires_review" }] }))
      .toThrow(/à vérifier/i);
    expect(() => buildGdjInvoicePaymentLines({ ...quote, lines: [{ ...quote.lines[0], tariffRuleId: undefined }, quote.lines[1]] }))
      .toThrow(/tarif/i);
    expect(() => buildGdjInvoicePaymentLines({ ...quote, lines: [quote.lines[0], quote.lines[0]] }))
      .toThrow(/dupliquée/i);
    expect(() => buildGdjInvoicePaymentLines({ ...quote, invoiceTotalXof: 10000 }))
      .toThrow(/ne correspond pas/i);
  });

  it("rejects included lines that carry a price", () => {
    expect(() => buildGdjInvoicePaymentLines({ ...quote, lines: [{ ...quote.lines[2], amountXof: 1, amountGdj: 4 }, quote.lines[0], quote.lines[1]] }))
      .toThrow(/incluse/i);
  });
});
