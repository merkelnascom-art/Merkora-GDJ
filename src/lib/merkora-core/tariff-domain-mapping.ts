import type { SolutionDomainId } from "./solution-catalog";

const TARIFF_DOMAIN_ALIASES: Record<SolutionDomainId, readonly string[]> = {
  attendance: ["organisation", "emploi-rh", "education", "applications"],
  reservation: ["tourisme-hotellerie", "transport-logistique", "commerce", "web-presence"],
  finance: ["finance"],
  education: ["education"],
  architecture: ["immobilier", "infrastructure", "industrie-artisanat"],
  social_network: ["communautes", "medias", "medias-communication"],
  game: ["game", "sport"],
  code_generation: ["applications", "ia-donnees", "infrastructure"],
  commerce: ["commerce"],
  business_management: ["organisation", "administration", "emploi-rh", "finance", "services-professionnels"],
  telecommunications: ["infrastructure", "integrations"],
  health: ["sante"],
  agriculture: ["agriculture"],
  transport: ["transport-logistique", "infrastructure"],
  media: ["culture-arts", "medias", "medias-communication", "web-presence"],
  digitization: ["applications", "infrastructure", "web-presence", "ia-donnees", "integrations"],
};

/** Expands the product-flow domain vocabulary into the tariff registry's domain IDs. */
export function expandTariffDomainIds(domainIds: readonly string[]): string[] {
  const expanded = new Set<string>();
  for (const domainId of domainIds) {
    expanded.add(domainId);
    const aliases = TARIFF_DOMAIN_ALIASES[domainId as SolutionDomainId];
    for (const alias of aliases ?? []) expanded.add(alias);
  }
  return [...expanded];
}
