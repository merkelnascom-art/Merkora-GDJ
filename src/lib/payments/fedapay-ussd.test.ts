import { describe, expect, it } from "vitest";
import { buildFedaPayMerchantUssdCode } from "./fedapay-ussd";

describe("FedaPay merchant USSD code", () => {
  it("inserts the exact XOF amount into the agreed merchant code", () => {
    expect(buildFedaPayMerchantUssdCode(250)).toBe("*601*14*51251*250#");
    expect(buildFedaPayMerchantUssdCode(12500)).toBe("*601*14*51251*12500#");
  });

  it("rejects amounts outside the supported XOF range", () => {
    expect(() => buildFedaPayMerchantUssdCode(249)).toThrow(/montant USSD/i);
    expect(() => buildFedaPayMerchantUssdCode(250.5)).toThrow(/montant USSD/i);
    expect(() => buildFedaPayMerchantUssdCode(Number.NaN)).toThrow(/montant USSD/i);
  });
});
