import type { QuoteComplexity, QuoteScopeItem } from "./quote-engine";
import type { SolutionProposal } from "./solution-proposal";
import type { WorkspacePlan } from "./screen-seven";
import type { ManagedTariffRule } from "./tariff-registry";
import { expandTariffDomainIds } from "./tariff-domain-mapping";

export interface BuildProjectQuoteScopeInput {
  proposal: SolutionProposal;
  plan: WorkspacePlan;
  tariffRules: readonly ManagedTariffRule[];
}

export interface ProjectQuoteScope {
  items: QuoteScopeItem[];
  complexity: QuoteComplexity;
  selectedTariffId?: string;
  selection: "metier_match" | "product_type_fallback" | "needs_review";
}

const PRODUCT_TYPE_BASE_CAPABILITY: Record<string, string> = {
  showcase_website: "WEB-001",
  web_platform: "APP-002",
  mobile_app: "APP-003",
  web_application: "APP-001",
  booking_solution: "WEB-009",
  ecommerce: "WEB-007",
  game: "APP-005",
  generator: "APP-005",
  architecture_workspace: "APP-005",
  operational_solution: "APP-005",
  custom_product: "APP-005",
};

const STOP_WORDS = new Set([
  "avec", "dans", "pour", "par", "sur", "les", "des", "une", "aux", "qui", "que", "son", "ses",
  "leur", "leurs", "est", "sont", "être", "avoir", "faire", "plus", "moins", "tous", "toutes",
  "projet", "produit", "solution", "outil", "plateforme", "application", "site", "web", "mobile",
  "logiciel", "système", "numerique", "numérique", "gestion", "service",
]);

const CROSS_CUTTING_COMPONENTS = [
  /notification|alerte|rappel|whatsapp|sms|email|courriel|messagerie/i,
  /authentification|connexion|mot de passe|profil utilisateur|gestion des rôles|permission/i,
  /tableau de bord|dashboard|recherche|filtre|historique|journal d.audit/i,
];

const COMPLEXITY_SIGNALS = [
  /multi[- ]?sites?|multi[- ]?agences?|plusieurs établissements|multi[- ]?tenant/i,
  /abonnement|récurrent|échéance|facturation périodique/i,
  /automatisation|workflow|validation en plusieurs étapes|approbation/i,
  /api|intégration|synchronisation|interopérabilité|webhook/i,
  /paiement|portefeuille|transfert|encaissement|transaction/i,
  /biométrie|empreinte|reconnaissance faciale|contrôle d'accès/i,
  /intelligence artificielle|\bia\b|apprentissage automatique|analyse prédictive/i,
  /temps réel|hors ligne|offline|géolocalisation|suivi en direct/i,
  /audit|traçabilité|conformité|chiffrement|données sensibles/i,
  /marketplace|multi[- ]?vendeurs?|réseau de partenaires|place de marché/i,
];

function normalize(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
}

function tokens(value: string): Set<string> {
  return new Set(
    normalize(value)
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .map((token) => token.length > 4 && token.endsWith("s") ? token.slice(0, -1) : token)
      .filter((token) => token.length >= 3 && !STOP_WORDS.has(token)),
  );
}

function projectComplexity(proposal: SolutionProposal, plan: WorkspacePlan): QuoteComplexity {
  const acceptedCoreComponents = proposal.components.filter((component) =>
    (component.status === "accepted" || component.status === "modified") &&
    !CROSS_CUTTING_COMPONENTS.some((pattern) => pattern.test(component.title)),
  ).length;
  const domainCount = new Set(proposal.productProfile?.domainIds ?? []).size;
  const operationalRoleCount = plan.roles.filter((role) =>
    role.enabled && role.scope === "operational",
  ).length;
  const eventCount = plan.events.length;
  const narrative = [
    proposal.title, proposal.description, proposal.problem, proposal.objective,
    proposal.operatingPrinciple,
  ].join(" ");
  const complexitySignalCount = COMPLEXITY_SIGNALS.filter((pattern) => pattern.test(narrative)).length;

  let score = acceptedCoreComponents >= 10 ? 6
    : acceptedCoreComponents >= 6 ? 4
      : acceptedCoreComponents >= 3 ? 2
        : 0;
  if (operationalRoleCount >= 4) score += 2;
  else if (operationalRoleCount >= 2) score += 1;
  if (domainCount >= 3) score += 4;
  else if (domainCount === 2) score += 2;
  if (eventCount >= 3) score += 2;
  else if (eventCount > 0) score += 1;
  score += Math.min(complexitySignalCount, 5);

  if (score >= 9) return "very_complex";
  if (score >= 6) return "complex";
  if (score >= 3) return "standard";
  return "simple";
}

function isProjectTariff(rule: ManagedTariffRule): boolean {
  return rule.status === "active" &&
    rule.billingMode === "fixed" &&
    normalize(rule.unitLabel) === "projet" &&
    Number.isSafeInteger(rule.unitPriceXof) &&
    rule.unitPriceXof > 0;
}

function findMetierTariff(
  proposal: SolutionProposal,
  rules: readonly ManagedTariffRule[],
): ManagedTariffRule | undefined {
  const profileDomains = expandTariffDomainIds(proposal.productProfile?.domainIds ?? []);
  const context = tokens([
    proposal.title,
    proposal.productProfile?.projectName ?? "",
    proposal.description,
    proposal.problem,
    proposal.objective,
    proposal.operatingPrinciple,
  ].join(" "));
  const candidates = rules
    .filter(isProjectTariff)
    // HST-* rows are imported market-reference benchmarks, not MerKora's
    // accessible client tariff list. Prefer the canonical active price rows.
    .filter((rule) => !rule.capabilityId.startsWith("HST-"))
    .filter((rule) => !rule.domainIds?.length || profileDomains.length === 0 ||
      rule.domainIds.some((domain) => profileDomains.includes(domain)))
    .map((rule) => {
      const labelTokens = [...tokens(rule.name)];
      const distinctiveTokens = labelTokens.filter((token) => !STOP_WORDS.has(token));
      const matched = distinctiveTokens.filter((token) => context.has(token)).length;
      return { rule, score: distinctiveTokens.length ? matched / distinctiveTokens.length : 0, matched };
    })
    .filter((candidate) => candidate.matched > 0 && candidate.matched === tokens(candidate.rule.name).size)
    .sort((a, b) => b.score - a.score || b.matched - a.matched);

  if (candidates.length === 0) return undefined;
  const best = candidates[0];
  const tied = candidates.filter((candidate) =>
    candidate.score === best.score && candidate.matched === best.matched,
  );
  return tied.length === 1 ? best.rule : undefined;
}

function findProductTypeFallback(
  productTypeId: string,
  rules: readonly ManagedTariffRule[],
): ManagedTariffRule | undefined {
  const capabilityId = PRODUCT_TYPE_BASE_CAPABILITY[productTypeId];
  if (!capabilityId) return undefined;
  const matches = rules.filter((rule) => isProjectTariff(rule) && rule.capabilityId === capabilityId);
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Prices the whole initial product once. Accepted capabilities remain in the
 * dossier as scope evidence; they never become separate initial quote lines.
 */
export function buildProjectQuoteScope(input: BuildProjectQuoteScopeInput): ProjectQuoteScope {
  const { proposal, plan, tariffRules } = input;
  const productTypeId = proposal.productProfile?.productTypeId ?? plan.productTypeId;
  const complexity = projectComplexity(proposal, plan);
  const matchedMetier = findMetierTariff(proposal, tariffRules);
  const productTypeBase = findProductTypeFallback(productTypeId, tariffRules);
  // A métier-specific tariff can raise the base price, but a low-priced
  // subdomain tariff must never undercut the selected product type itself.
  const rule = matchedMetier && productTypeBase
    ? (matchedMetier.unitPriceXof >= productTypeBase.unitPriceXof ? matchedMetier : productTypeBase)
    : matchedMetier ?? productTypeBase;
  const selection = !rule
    ? "needs_review"
    : rule === matchedMetier
      ? "metier_match"
      : "product_type_fallback";

  const domainId = rule?.domainIds?.find((domain) =>
    expandTariffDomainIds(proposal.productProfile?.domainIds ?? []).includes(domain),
  ) ?? rule?.domainIds?.[0] ?? proposal.productProfile?.domainIds[0] ?? "general";

  const item: QuoteScopeItem = {
    id: "project-package",
    label: `Conception et réalisation du projet « ${proposal.productProfile?.projectName || plan.projectName || proposal.title} »`,
    domainId,
    capabilityId: rule?.capabilityId ?? `unmapped-project:${productTypeId}`,
    billingKey: `project:${proposal.projectId}`,
    billingTreatment: rule ? "billable" : "manual_review",
    commercialRole: "package",
    ...(rule ? { tariffRuleId: rule.id, unitLabel: rule.unitLabel } : {}),
    quantity: 1,
    complexity,
  };

  return {
    items: [item],
    complexity,
    ...(rule ? { selectedTariffId: rule.id } : {}),
    selection,
  };
}
