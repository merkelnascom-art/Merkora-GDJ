import type { QuoteScopeItem } from "./quote-engine";
import type { ManagedTariffRule } from "./tariff-registry";
import { expandTariffDomainIds } from "./tariff-domain-mapping";

export interface AutomaticPricingComponent {
  id: string;
  title: string;
  status: "suggested" | "accepted" | "modified" | "rejected";
  domainIds?: readonly string[];
  pricing?: {
    capabilityId?: string;
    tariffRuleId?: string;
    moduleId?: string;
    quantity?: number;
    complexity?: "simple" | "standard" | "complex" | "very_complex";
    billingTreatment?: "included" | "billable" | "manual_review";
    commercialRole?: "package" | "module" | "stage" | "standalone_service" | "external_cost";
    billingKey?: string;
  };
}

export interface BuildAutomaticScopeInput {
  domainIds: readonly string[];
  components: readonly AutomaticPricingComponent[];
  tariffRules: readonly ManagedTariffRule[];
}

function normalizeLabel(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .trim()
    .toLocaleLowerCase("fr")
    .replace(/\\s+/g, " ");
}

function matchesDomain(rule: ManagedTariffRule, domains: readonly string[]): boolean {
  return !rule.domainIds?.length || domains.some((domain) => rule.domainIds?.includes(domain));
}

/**
 * Builds commercial scope exclusively from client-accepted components.
 * A rule is linked only by an explicit capability/rule ID or an exact normalized
 * label. Fuzzy matches are deliberately forbidden: an uncertain component is
 * sent to PCTD review instead of receiving an invented tariff.
 */
export function buildAutomaticScopeItems(input: BuildAutomaticScopeInput): QuoteScopeItem[] {
  return input.components
    .filter((component) => component.status === "accepted" || component.status === "modified")
    .map((component) => {
      const pricing = component.pricing ?? {};
      const domains = component.domainIds?.length ? component.domainIds : input.domainIds;
      const tariffDomains = expandTariffDomainIds(domains);
      const capabilityId = pricing.capabilityId?.trim();
      const requestedRuleId = pricing.tariffRuleId?.trim();
      const candidates = input.tariffRules.filter((rule) => {
        if (rule.status !== "active" || !matchesDomain(rule, tariffDomains)) return false;
        if (requestedRuleId) return rule.id === requestedRuleId;
        if (capabilityId) return rule.capabilityId === capabilityId;
        return normalizeLabel(rule.name) === normalizeLabel(component.title);
      });

      const resolved = candidates.length === 1 ? candidates[0] : undefined;
      const domainId = resolved?.domainIds?.find((domain) => tariffDomains.includes(domain))
        ?? domains[0]
        ?? tariffDomains[0]
        ?? "general";
      const missingVariableQuantity = resolved?.billingMode === "variable"
        && (!Number.isSafeInteger(pricing.quantity) || (pricing.quantity ?? 0) < 1 || (pricing.quantity ?? 0) > 100000);
      const billingTreatment = pricing.billingTreatment === "included"
        ? "included"
        : pricing.billingTreatment === "manual_review" || missingVariableQuantity || !resolved || candidates.length !== 1
          ? "manual_review"
          : resolved.billingMode === "included"
            ? "included"
            : resolved.billingMode === "manual_review"
              ? "manual_review"
              : "billable";

      return {
        id: component.id,
        label: component.title,
        domainId,
        capabilityId: resolved?.capabilityId ?? capabilityId ?? `unmapped:${component.id}`,
        ...(pricing.moduleId ? { moduleId: pricing.moduleId } : {}),
        ...((pricing.billingKey ?? resolved?.capabilityId) ? { billingKey: pricing.billingKey ?? resolved?.capabilityId } : {}),
        billingTreatment,
        commercialRole: pricing.commercialRole ?? "module",
        ...(resolved ? { tariffRuleId: resolved.id, unitLabel: resolved.unitLabel } : {}),
        quantity: pricing.quantity ?? 1,
        complexity: pricing.complexity ?? "standard",
      };
    });
}
