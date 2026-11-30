import { describe, expect, it } from "vitest";
import { normalizeGdjWalletReference } from "./gdj-wallet-reference";

describe("GDJ wallet public reference", () => {
  it("accepts the G…D…J format", () => {
    expect(normalizeGdjWalletReference("GABCDE D1234J")).toBe("GABCDED1234J");
  });

  it("normalizes lowercase and spacing", () => {
    expect(normalizeGdjWalletReference(" gabcded1234j ")).toBe("GABCDED1234J");
  });

  it("rejects the old long GDJ-prefixed number", () => {
    expect(() => normalizeGdjWalletReference("GDJ-98753269986")).toThrow(/GxxxxxDxxxxJ/);
  });
});
