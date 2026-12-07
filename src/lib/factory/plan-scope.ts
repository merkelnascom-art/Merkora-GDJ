type EvidenceRecord = Record<string, unknown>;
type FactoryEvidenceItem = {
  id: string;
  value: string;
  sourceQuote: string | null;
  sourceMessageId: string | null;
};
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
  evidenceItems: FactoryEvidenceItem[];
};

/**
 * Groups validated evidence by dossier dimension without dropping individual
 * statements. The task planner later atomizes evidenceItems into requirements.
 */
export function buildFactoryScope(evidence: unknown): FactoryScopeItem[] {
  if (!Array.isArray(evidence)) return [];
  const groups = new Map<string, FactoryEvidenceItem[]>();
  const seen = new Set<string>();
  let totalCharacters = 0;
  let evidenceIndex = 0;

  for (const entry of evidence) {
    if (!isRecord(entry) || entry.status !== "validated" ||
        typeof entry.value !== "string" || !entry.value.trim()) continue;

    const value = entry.value.trim();
    const dimension = typeof entry.dimension === "string" && entry.dimension.trim()
      ? entry.dimension.trim()
      : "unspecified";
    const sourceQuote = typeof entry.sourceQuote === "string" && entry.sourceQuote.trim()
      ? entry.sourceQuote.trim() : null;
    const sourceMessageId = typeof entry.sourceMessageId === "string" && entry.sourceMessageId.trim()
      ? entry.sourceMessageId.trim() : null;

    if (value.length > 16_000 || dimension.length > 60 ||
        (sourceQuote !== null && sourceQuote.length > 16_000) ||
        (sourceMessageId !== null && sourceMessageId.length > 120)) {
      throw new Error("Une preuve validée du dossier dépasse la limite de conservation intégrale.");
    }

    const dedupeKey = dimension + "\u0000" + value;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    totalCharacters += value.length + (sourceQuote?.length ?? 0);
    if (totalCharacters > 100_000 || evidenceIndex >= 200) {
      throw new Error("Le dossier dépasse la capacité sûre de compilation des preuves. Aucune preuve n'a été supprimée.");
    }

    evidenceIndex += 1;
    const items = groups.get(dimension) ?? [];
    items.push({
      id: "evidence-" + evidenceIndex,
      value,
      sourceQuote,
      sourceMessageId,
    });
    groups.set(dimension, items);
  }

  if (groups.size > 30) {
    throw new Error("Le dossier contient plus de 30 dimensions distinctes. Une consolidation du dossier est nécessaire avant fabrication.");
  }

  return Array.from(groups, ([dimension, evidenceItems], index) => {
    const firstValue = evidenceItems[0]?.value ?? "";
    const excerpt = firstValue.replace(/\s+/g, " ").slice(0, 72);
    const title = (dimension + ": " + excerpt).slice(0, 100);
    const single = evidenceItems.length === 1 ? evidenceItems[0] : null;
    const description = single
      ? single.value.slice(0, 500)
      : evidenceItems.length + " preuves validées à décomposer dans la dimension " + dimension + ".";
    return {
      id: "scope-" + (index + 1),
      title: title || "Éléments validés " + (index + 1),
      description,
      dimension,
      value: single ? single.value : evidenceItems.length + " preuves validées",
      sourceQuote: single?.sourceQuote ?? null,
      sourceMessageId: single?.sourceMessageId ?? null,
      evidenceItems,
    };
  });
}
