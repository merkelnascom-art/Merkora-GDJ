type EvidenceRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is EvidenceRecord =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

export type FactoryScopeItem = {
  id: string;
  title: string;
  description: string;
  dimension: string;
  value: string;
  sourceQuote: string | null;
  sourceMessageId: string | null;
};

/**
 * Converts only explicitly validated dossier evidence into the worker's
 * module contract while retaining the original value and its provenance.
 */
export function buildFactoryScope(evidence: unknown): FactoryScopeItem[] {
  if (!Array.isArray(evidence)) return [];
  const seen = new Set<string>();
  const scope: FactoryScopeItem[] = [];

  for (const entry of evidence) {
    if (!isRecord(entry) || entry.status !== "validated" ||
        typeof entry.value !== "string" || !entry.value.trim()) continue;

    const value = entry.value.trim().slice(0, 4000);
    const dimension = typeof entry.dimension === "string" && entry.dimension.trim()
      ? entry.dimension.trim().slice(0, 60)
      : "unspecified";
    const dedupeKey = dimension + "\\u0000" + value;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    if (scope.length >= 30) break;

    const excerpt = value.replace(/\\s+/g, " ").slice(0, 72);
    const title = (dimension + ": " + excerpt).slice(0, 100);
    scope.push({
      id: dimension + "-" + (scope.length + 1),
      title: title || "Élément de périmètre " + (scope.length + 1),
      description: value.slice(0, 500),
      dimension,
      value,
      sourceQuote: typeof entry.sourceQuote === "string" ? entry.sourceQuote.slice(0, 4000) : null,
      sourceMessageId: typeof entry.sourceMessageId === "string" ? entry.sourceMessageId : null,
    });
  }

  return scope;
}
