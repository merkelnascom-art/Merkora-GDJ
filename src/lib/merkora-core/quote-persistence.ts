import type { AutomaticQuote } from "./quote-engine";

export interface ClientQuoteDraftInput {
  quote: AutomaticQuote;
  requestId: string;
  clientUserId: string;
  adminUserId: string;
  quoteGroupId: string;
  quoteVersionId: string;
  versionNumber: number;
  evaluationId: string;
}

export interface ClientQuoteDraftRecords {
  quoteGroup: {
    id: string;
    request_id: string;
    client_user_id: string;
    created_by: string;
  };
  quoteVersion: {
    id: string;
    quote_id: string;
    client_user_id: string;
    version_number: number;
    snapshot: Record<string, unknown>;
    currency: "XOF";
    total_amount: number;
    valid_until: string;
    published_at: null;
    created_by: string;
  };
  evaluation: {
    id: string;
    journey: AutomaticQuote["journey"];
    source_type: "client_request";
    source_id: string;
    client_user_id: string;
    scope_snapshot: Record<string, unknown>;
    tariff_snapshot: Record<string, unknown>;
    calculation_snapshot: AutomaticQuote;
    tariff_set_version: string;
    currency: "XOF";
    total_amount_xof: number;
    status: AutomaticQuote["status"];
    quote_version_id: string;
  };
}

function requireIdentifier(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`L'identifiant ${label} est obligatoire.`);
  return normalized;
}

/**
 * Converts the pure PCTD calculation into records for the existing,
 * versioned client quote workflow. It deliberately creates an unpublished
 * version: only a separate admin publication action may make it visible.
 */
export function buildClientQuoteDraftRecords(
  input: ClientQuoteDraftInput,
): ClientQuoteDraftRecords {
  const requestId = requireIdentifier(input.requestId, "de demande");
  const clientUserId = requireIdentifier(input.clientUserId, "client");
  const adminUserId = requireIdentifier(input.adminUserId, "administrateur");
  const quoteGroupId = requireIdentifier(input.quoteGroupId, "de devis");
  const quoteVersionId = requireIdentifier(input.quoteVersionId, "de version");
  const evaluationId = requireIdentifier(input.evaluationId, "d'évaluation");

  if (!Number.isSafeInteger(input.versionNumber) || input.versionNumber < 1) {
    throw new Error("Le numéro de version doit être un entier positif.");
  }

  const { quote } = input;
  const createdAt = Date.parse(quote.createdAt);
  const expiresAt = Date.parse(quote.expiresAt);
  if (!Number.isFinite(createdAt) || !Number.isFinite(expiresAt) || expiresAt <= createdAt) {
    throw new Error("La période de validité du devis est invalide.");
  }

  for (const [label, amount] of [
    ["total MerKora", quote.totalXof],
    ["coûts externes", quote.externalCostsXof],
    ["total client", quote.customerTotalXof],
    ["total GDJ des prestations MerKora", quote.totalGdj],
    ["total GDJ payable", quote.customerTotalGdj],
  ] as const) {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new Error(`Le ${label} doit être un montant entier positif ou nul.`);
    }
  }

  if (quote.customerTotalXof !== quote.totalXof + quote.externalCostsXof) {
    throw new Error("Le total client doit correspondre aux prestations MerKora et aux coûts externes séparés.");
  }

  if (quote.totalGdj !== quote.totalXof * 4) {
    throw new Error("La conversion GDJ des prestations MerKora ne correspond pas au taux officiel de 4 GDJ par FCFA.");
  }

  if (quote.customerTotalGdj !== quote.customerTotalXof * 4) {
    throw new Error("Le montant total payable en GDJ doit inclure les prestations et les coûts externes au taux officiel de 4 GDJ par FCFA.");
  }

  const validUntil = new Date(expiresAt).toISOString().slice(0, 10);
  const tariffRuleIds = [...new Set(
    quote.lines.map((line) => line.tariffRuleId).filter((id): id is string => Boolean(id)),
  )];

  return {
    quoteGroup: {
      id: quoteGroupId,
      request_id: requestId,
      client_user_id: clientUserId,
      created_by: adminUserId,
    },
    quoteVersion: {
      id: quoteVersionId,
      quote_id: quoteGroupId,
      client_user_id: clientUserId,
      version_number: input.versionNumber,
      snapshot: {
        quote,
        merKoraServiceTotalXof: quote.totalXof,
        externalCostsXof: quote.externalCostsXof,
        customerTotalXof: quote.customerTotalXof,
        merKoraServiceTotalGdj: quote.totalGdj,
        customerTotalGdj: quote.customerTotalGdj,
        totalGdj: quote.customerTotalGdj,
      },
      currency: "XOF",
      total_amount: quote.customerTotalXof,
      valid_until: validUntil,
      published_at: null,
      created_by: adminUserId,
    },
    evaluation: {
      id: evaluationId,
      journey: quote.journey,
      source_type: "client_request",
      source_id: requestId,
      client_user_id: clientUserId,
      scope_snapshot: {
        commercialMode: quote.commercialMode,
        items: quote.lines,
      },
      tariff_snapshot: {
        version: quote.tariffVersion,
        ruleIds: tariffRuleIds,
      },
      calculation_snapshot: quote,
      tariff_set_version: quote.tariffVersion,
      currency: "XOF",
      total_amount_xof: quote.customerTotalXof,
      status: quote.status,
      quote_version_id: quoteVersionId,
    },
  };
}
