import { describe, expect, it } from "vitest";
import { buildFeexpayHistoryRequest, getFeexpayPayinEndpoint } from "./feexpay-v2";

describe("FeexPay V2 helpers", () => {
  it("routes the three Benin mobile money networks to their exact V2 endpoints", () => {
    expect(getFeexpayPayinEndpoint("MTN")).toBe("/api/transactions/public/requesttopay/mtn");
    expect(getFeexpayPayinEndpoint("MOOV")).toBe("/api/transactions/public/requesttopay/moov");
    expect(getFeexpayPayinEndpoint("CELTIIS BJ")).toBe("/api/transactions/public/requesttopay/celtiis_bj");
  });

  it("accepts a history period of at most 31 calendar days", () => {
    expect(() => buildFeexpayHistoryRequest({
      start_date: "2026-07-01", end_date: "2026-07-31", shop: "shop",
    })).not.toThrow();
    expect(() => buildFeexpayHistoryRequest({
      start_date: "2026-07-01", end_date: "2026-08-01", shop: "shop",
    })).toThrow();
  });

  it("rejects invalid dates and unsupported filters", () => {
    expect(() => buildFeexpayHistoryRequest({
      start_date: "2026-02-30", end_date: "2026-03-01", shop: "shop",
    })).toThrow();
    expect(() => buildFeexpayHistoryRequest({
      start_date: "2026-07-01", end_date: "2026-07-02", shop: "shop", reseau: "UNKNOWN",
    })).toThrow();
  });
});
