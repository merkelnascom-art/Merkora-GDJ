import {
  buildHybridDomainComposition,
  getBaselineModuleLabel,
  getDomainCatalog,
  getProductType,
  type SolutionDomainId,
  type SolutionNavigationStyle,
  type SolutionProductTypeId,
} from "./solution-catalog";
import type { SolutionProposal } from "./solution-proposal";
import type { WorkspacePlan } from "./screen-seven";

export type ScreenSevenPalette = "blue" | "violet" | "emerald" | "amber" | "rose" | "teal" | "slate";
export type ScreenSevenVisualFamily =
  | "commerce" | "education" | "gaming" | "health" | "finance"
  | "logistics" | "creative" | "operations" | "digital" | "hybrid" | "general";

export interface ScreenSevenVisualSection {
  id: string;
  title: string;
  description: string;
  status: "accepted" | "modified" | "proposed";
  source: "client_definition" | "product_baseline" | "domain_catalog";
}

export interface ScreenSevenVisualRole {
  id: string;
  label: string;
  description: string;
  access: string;
  permissions: string[];
  status: "proposed";
}

export interface ScreenSevenVisualModel {
  projectName: string;
  productTypeId: SolutionProductTypeId;
  productTypeLabel: string;
  family: ScreenSevenVisualFamily;
  domainLabels: string[];
  navigationStyle: SolutionNavigationStyle;
  palette: ScreenSevenPalette;
  visualMood: string;
  heroTitle: string;
  heroDescription: string;
  heroAction: string;
  sections: ScreenSevenVisualSection[];
  roles: ScreenSevenVisualRole[];
  assetBriefs: string[];
  brandingLabel: string;
  dataNotice: string;
  visualPrompt: string;
  projectContext: string;
}

const familyByProduct: Partial<Record<SolutionProductTypeId, ScreenSevenVisualFamily>> = {
  showcase_website: "digital",
  web_platform: "digital",
  mobile_app: "digital",
  web_application: "operations",
  booking_solution: "operations",
  ecommerce: "commerce",
  game: "gaming",
  generator: "creative",
  architecture_workspace: "creative",
  operational_solution: "operations",
};

const domainFamily: Partial<Record<SolutionDomainId, ScreenSevenVisualFamily>> = {
  commerce: "commerce",
  education: "education",
  game: "gaming",
  health: "health",
  finance: "finance",
  transport: "logistics",
  agriculture: "operations",
  media: "creative",
  attendance: "operations",
  reservation: "operations",
  business_management: "operations",
  social_network: "digital",
  telecommunications: "digital",
  architecture: "creative",
  code_generation: "digital",
  digitization: "operations",
};

const visualMoods: Record<ScreenSevenVisualFamily, string> = {
  commerce: "Identité de marque expressive, photographie produit généreuse et parcours d'achat rassurant.",
  education: "Direction pédagogique claire, progression visible et illustrations chaleureuses.",
  gaming: "Univers immersif, scènes cinématiques, contraste maîtrisé et navigation ludique.",
  health: "Interface apaisante, sobre et très lisible, avec une hiérarchie claire des informations.",
  finance: "Design précis et rassurant, chiffres alignés, statuts explicites et graphiques vérifiables.",
  logistics: "Interface opérationnelle, cartes lisibles, statuts visibles et actions rapides sur mobile.",
  creative: "Direction artistique affirmée, compositions éditoriales et médias mis en valeur.",
  operations: "Interface structurée, navigation adaptée aux rôles et actions métier rapides.",
  digital: "Design produit contemporain, composants cohérents et navigation claire.",
  hybrid: "Identité cohérente combinant plusieurs univers métier sans effacer leurs parcours spécifiques.",
  general: "Direction visuelle à préciser à partir des éléments confirmés du dossier.",
};

const MAX_SECTION_LABEL_LENGTH = 48;
const MAX_SECTION_DESCRIPTION_LENGTH = 180;
const MAX_VISIBLE_SECTIONS = 10;

function normalizeVisualText(value: string): string {
  return value.replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim();
}

/** UI labels must be short functional names, never pasted client paragraphs. */
function visualLabel(value: string): string | null {
  const label = normalizeVisualText(value);
  const words = label.split(" ").filter(Boolean);
  if (!label || label.length > MAX_SECTION_LABEL_LENGTH || words.length > 7) return null;
  if (/[.!?;]$/.test(label) || /^(?:je veux|nous voulons|j'aimerais|j’aimerais|mon objectif|le but est)\\b/i.test(label)) return null;
  return label;
}

function visualDescription(value: string): string {
  const normalized = normalizeVisualText(value);
  if (!normalized) return "Détail à préciser avec le client.";
  const firstSentence = normalized.split(/(?<=[.!?])\\s+/)[0] ?? normalized;
  if (firstSentence.length <= MAX_SECTION_DESCRIPTION_LENGTH) return firstSentence;
  const shortened = firstSentence.slice(0, MAX_SECTION_DESCRIPTION_LENGTH - 1);
  const lastSpace = shortened.lastIndexOf(" ");
  return (lastSpace > 90 ? shortened.slice(0, lastSpace) : shortened).trimEnd() + "…";
}

function shortHeroDescription(proposal: SolutionProposal, projectName: string): string {
  for (const candidate of [proposal.objective, proposal.description]) {
    const normalized = normalizeVisualText(candidate);
    if (normalized && normalized.length <= MAX_SECTION_DESCRIPTION_LENGTH && normalized.split(" ").length <= 24) {
      return normalized;
    }
  }
  return `Un aperçu conçu autour de « ${projectName} », de ses usages et des besoins confirmés.`;
}

const assetBriefs: Record<ScreenSevenVisualFamily, string[]> = {
  commerce: ["Photographies de produits, créations, vitrines ou services correspondant exactement à l'offre décrite.", "Visuels de commande, retrait ou livraison uniquement lorsque ces parcours font partie du dossier."],
  education: ["Illustrations ou photographies d'apprentissage, de découverte de compétences et de parcours.", "Visuels de progression et d'activités sans résultats scolaires inventés."],
  gaming: ["Illustrations originales de personnages, environnements, objets et scènes correspondant à l'univers du jeu.", "Icônes de missions, niveaux et progression adaptées aux mécaniques décrites."],
  health: ["Visuels professionnels de soins ou d'équipements adaptés au contexte confirmé.", "Aucun dossier patient, résultat médical ou témoignage réel ne doit être inventé."],
  finance: ["Graphiques de démonstration explicitement signalés comme fictifs jusqu'à réception de données.", "Illustrations sobres pour factures, opérations et rapports ; aucun solde réel inventé."],
  logistics: ["Visuels de véhicules, colis, équipes et itinéraires adaptés au service décrit.", "Cartes et positions simulées clairement identifiées comme démonstration."],
  creative: ["Visuels de portfolio, photographie, vidéo ou créations graphiques en cohérence avec le brief.", "Les logos et contenus de marques tierces nécessitent une autorisation ou une ressource fournie."],
  operations: ["Illustrations discrètes des équipes, équipements et lieux de travail concernés.", "Graphiques et statuts de démonstration sans chiffres présentés comme réels."],
  digital: ["Illustrations produit, captures de fonctionnalités et icônes cohérentes avec les usages.", "Les références graphiques fournies par le client priment sur les visuels génériques."],
  hybrid: ["Un ensemble d'images et d'illustrations distinct pour chaque domaine réellement présent dans le projet.", "Une même identité graphique relie les espaces sans mélanger les contextes métier."],
  general: ["Les visuels seront choisis après clarification de l'activité, du public, du contexte et des références souhaitées."],
};

function familyFor(profile: SolutionProposal["productProfile"]): ScreenSevenVisualFamily {
  if (!profile) return "general";
  const families = [...new Set(profile.domainIds.map((id) => domainFamily[id]).filter((item): item is ScreenSevenVisualFamily => Boolean(item)))];
  if (families.length > 1) return "hybrid";
  if (families.length === 1) return families[0];
  // With no recognized domain, let the client's project context drive the art direction.
  // A generic product format (for example, web_platform) must not force an unrelated sector into a digital template.
  return "general";
}

function defaultAction(productTypeId: SolutionProductTypeId): string {
  const actions: Record<SolutionProductTypeId, string> = {
    showcase_website: "Découvrir les services",
    web_platform: "Accéder à mon espace",
    mobile_app: "Commencer",
    web_application: "Ouvrir l'espace de travail",
    booking_solution: "Consulter les disponibilités",
    ecommerce: "Explorer le catalogue",
    game: "Jouer maintenant",
    generator: "Créer un premier résultat",
    architecture_workspace: "Explorer le projet",
    operational_solution: "Voir les opérations",
    custom_product: "Explorer le projet",
  };
  return actions[productTypeId];
}

function sectionsFor(proposal: SolutionProposal): ScreenSevenVisualSection[] {
  const clientSections: ScreenSevenVisualSection[] = proposal.components
    .filter((component) => component.status !== "rejected")
    .flatMap((component) => {
      const title = visualLabel(component.title);
      if (!title) return [];
      return [{
        id: component.id,
        title,
        description: visualDescription(component.description),
        status: component.status === "accepted" ? "accepted" : component.status === "modified" ? "modified" : "proposed",
        source: component.source === "validated_definition" || component.source === "project_evidence"
          ? "client_definition" as const
          : component.source === "catalog_suggestion" ? "domain_catalog" as const : "product_baseline" as const,
      }];
    });

  // Prefer the project's actual short, validated choices. Catalog defaults are
  // only a fallback when no usable client component exists; do not append every
  // baseline/domain module to an already populated project.
  let candidates = clientSections;
  if (candidates.length === 0 && proposal.productProfile) {
    const product = getProductType(proposal.productProfile.productTypeId);
    candidates = (product?.baselineModules ?? []).map((id) => ({
      id,
      title: getBaselineModuleLabel(id),
      description: visualDescription(product?.description ?? ""),
      status: "proposed" as const,
      source: "product_baseline" as const,
    }));
    if (candidates.length === 0) {
      candidates = buildHybridDomainComposition(proposal.productProfile.domainIds).modules.map((module) => ({
        id: module.id,
        title: module.label,
        description: visualDescription(module.description),
        status: "proposed" as const,
        source: "domain_catalog" as const,
      }));
    }
  }

  const unique = new Map<string, ScreenSevenVisualSection>();
  for (const section of candidates) {
    const key = section.title.toLocaleLowerCase("fr");
    if (!unique.has(key)) unique.set(key, section);
  }
  const sections = [...unique.values()];
  const confirmed = sections.filter((item) => item.status === "accepted" || item.status === "modified");
  const suggestions = sections.filter((item) => item.status === "proposed");
  return [...confirmed.slice(0, 8), ...suggestions.slice(0, Math.max(0, MAX_VISIBLE_SECTIONS - Math.min(confirmed.length, 8)))]
    .slice(0, MAX_VISIBLE_SECTIONS);
}

