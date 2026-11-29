import { describe, expect, it } from "vitest";
import { buildClientQuoteDraftRecords } from "./quote-persistence";
import type { AutomaticQuote } from "./quote-engine";

const quote: AutomaticQuote = {
  quoteId: "quote-1",
  journey: "drt",
  commercialMode: "custom_modular",
  currency: "XOF",
  tariffVersion: "tariffs-2026-11",
  status: "ready",
  customerCanAccept: true,
  totalXof: 50000,
  totalGdj: 200000,
  externalCostsXof: 15000,
  customerTotalXof: 65000,
  customerTotalGdj: 260000,
  lines: [{
    itemId: "module-a",
    label: "Gestion des apprenants",
    domainId: "education",
    capabilityId: "learner-management",
    moduleId: "learner_management",
    commercialRole: "module",
    quantity: 1,
    unitPriceXof: 50000,
    multiplier: 1,
    amountXof: 50000,
    amountGdj: 200000,
    status: "priced",
    tariffRuleId: "tariff-a",
  }, {
    itemId: "hosting",
    label: "Hébergement externe",
    domainId: "digital",
    capabilityId: "hosting",
    commercialRole: "external_cost",
    quantity: 1,
    unitPriceXof: 15000,
    multiplier: 1,
    amountXof: 15000,
    amountGdj: 0,
    status: "priced",
    tariffRuleId: "tariff-hosting",
  }],
  reviewReasons: [],
  createdAt: "2026-11-29T10:00:00.000Z",
  expiresAt: "2026-12-14T10:00:00.000Z",
  validityDays: 15,
};

describe("PCTD persistence adapter", () => {
  it("creates an unpublished quote version and a linked immutable evaluation", () => {
    const records = buildClientQuoteDraftRecords({
      quote,
      requestId: "request-1",
      clientUserId: "client-1",
      adminUserId: "admin-1",
      quoteGroupId: "quote-group-1",
      quoteVersionId: "quote-version-1",
      versionNumber: 1,
      evaluationId: "evaluation-1",
    });

    expect(records.quoteGroup).toEqual({
      id: "quote-group-1",
      request_id: "request-1",
      client_user_id: "client-1",
      created_by: "admin-1",
    });
    expect(records.quoteVersion).toMatchObject({
      id: "quote-version-1",
      quote_id: "quote-group-1",
      client_user_id: "client-1",
      version_number: 1,
      currency: "XOF",
      total_amount: 65000,
      valid_until: "2026-12-14",
      published_at: null,
      created_by: "admin-1",
    });
    expect(records.evaluation).toMatchObject({
      id: "evaluation-1",
      journey: "drt",
      source_type: "client_request",
      source_id: "request-1",
      client_user_id: "client-1",
      tariff_set_version: "tariffs-2026-11",
      currency: "XOF",
      total_amount_xof: 65000,
      status: "ready",
      quote_version_id: "quote-version-1",
    });
    expect(records.evaluation.calculation_snapshot).toMatchObject({
      totalXof: 50000,
      externalCostsXof: 15000,
      customerTotalXof: 65000,
      totalGdj: 200000,
      customerTotalGdj: 260000,
    });
    expect(records.quoteVersion.snapshot).toMatchObject({
      quote,
      merKoraServiceTotalXof: 50000,
      externalCostsXof: 15000,
      customerTotalXof: 65000,
      merKoraServiceTotalGdj: 200000,
      customerTotalGdj: 260000,
      totalGdj: 260000,
    });
  });

  it("keeps a provisional evaluation unpublished and never turns it into an acceptable quote", () => {
    const provisional = { ...quote, status: "provisional" as const, customerCanAccept: false, reviewReasons: [{
      itemId: "module-a",
      code: "missing_tariff" as const,
      message: "Tarif manquant",
    }] };
    const records = buildClientQuoteDraftRecords({
      quote: provisional,
      requestId: "request-2",
      clientUserId: "client-2",
      adminUserId: "admin-1",
      quoteGroupId: "quote-group-2",
      quoteVersionId: "quote-version-2",
      versionNumber: 1,
      evaluationId: "evaluation-2",
    });

    expect(records.quoteVersion.published_at).toBeNull();
    expect(records.evaluation.status).toBe("provisional");
    expect(records.evaluation.calculation_snapshot.customerCanAccept).toBe(false);
  });

  it("rejects invalid identifiers and non-positive version numbers", () => {
    expect(() => buildClientQuoteDraftRecords({
      quote,
      requestId: " ",
      clientUserId: "client-1",
      adminUserId: "admin-1",
      quoteGroupId: "quote-group-1",
      quoteVersionId: "quote-version-1",
      versionNumber: 1,
      evaluationId: "evaluation-1",
    })).toThrow(/identifiant/i);

    expect(() => buildClientQuoteDraftRecords({
      quote,
      requestId: "request-1",
      clientUserId: "client-1",
      adminUserId: "admin-1",
      quoteGroupId: "quote-group-1",
      quoteVersionId: "quote-version-1",
      versionNumber: 0,
      evaluationId: "evaluation-1",
    })).toThrow(/version/i);
  });
});
