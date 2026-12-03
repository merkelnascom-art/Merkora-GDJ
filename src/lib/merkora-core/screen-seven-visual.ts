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
  projectNameValid: boolean;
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
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

/** UI labels must be short functional names, never pasted client paragraphs. */
function visualLabel(value: string): string | null {
  const label = normalizeVisualText(value);
  const words = label.split(" ").filter(Boolean);
  if (!label || label.length > MAX_SECTION_LABEL_LENGTH || words.length > 7) return null;
  if (/[.!?;]$/.test(label) || /^(?:je veux|nous voulons|j'aimerais|j’aimerais|mon objectif|le but est)\b/i.test(label)) return null;
  return label;
}

function visualDescription(value: string): string {
  const normalized = normalizeVisualText(value);
  if (!normalized) return "Détail à préciser avec le client.";
  const firstSentence = normalized.split(/(?<=[.!?])\s+/)[0] ?? normalized;
  if (firstSentence.length <= MAX_SECTION_DESCRIPTION_LENGTH && firstSentence.split(" ").length <= 20) return firstSentence;
  return "Détail à préciser avec le client.";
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
    const baseline = (product?.baselineModules ?? []).map((id) => ({
      id,
      title: getBaselineModuleLabel(id),
      description: visualDescription(product?.description ?? ""),
      status: "proposed" as const,
      source: "product_baseline" as const,
    }));
    const composition = buildHybridDomainComposition(proposal.productProfile.domainIds);
    // Show a small, representative sample from every selected domain. This
    // keeps hybrid projects recognizably multi-domain without dumping the
    // entire catalogue into the mockup navigation.
    const domainModules = proposal.productProfile.domainIds.flatMap((domainId) =>
      composition.modules.filter((module) => module.domainIds.includes(domainId)).slice(0, 2),
    );
    const seen = new Set<string>();
    const uniqueDomainModules = domainModules.filter((module) => {
      if (seen.has(module.id)) return false;
      seen.add(module.id);
      return true;
    }).map((module) => ({
      id: module.id,
      title: module.label,
      description: visualDescription(module.description),
      status: "proposed" as const,
      source: "domain_catalog" as const,
    }));
    candidates = [...baseline, ...uniqueDomainModules];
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


export function validateScreenSevenReadiness(model: ScreenSevenVisualModel): string[] {
  const issues: string[] = [];
  if (!model.projectNameValid || model.projectName.trim().length < 3 || model.projectName.trim().length > 80) {
    issues.push("Le nom du projet doit être un intitulé court (80 caractères maximum).");
  }
  if (!model.heroDescription.trim() || model.heroDescription.length > MAX_SECTION_DESCRIPTION_LENGTH) {
    issues.push("La présentation principale de la maquette est absente ou trop longue.");
  }
  if (model.sections.length === 0) {
    issues.push("Aucun écran ou espace exploitable n'a été préparé pour la maquette.");
  }
  if (model.sections.length > MAX_VISIBLE_SECTIONS) {
    issues.push("La maquette contient trop d'écrans à présenter en même temps.");
  }
  if (model.sections.some((section) => section.title.length > MAX_SECTION_LABEL_LENGTH || section.title.split(" ").length > 7)) {
    issues.push("Un intitulé d'écran est trop long pour la navigation.");
  }
  if (model.sections.some((section) => section.description.length > MAX_SECTION_DESCRIPTION_LENGTH)) {
    issues.push("Une description d'écran dépasse la longueur prévue pour la maquette.");
  }
  return [...new Set(issues)];
}

export function buildScreenSevenVisualModel(
  proposal: SolutionProposal,
  plan: WorkspacePlan,
  palette: ScreenSevenPalette,
): ScreenSevenVisualModel {
  const profile = proposal.productProfile;
  const productTypeId = profile?.productTypeId ?? "operational_solution";
  const productType = getProductType(productTypeId);
  const domainIds = profile?.domainIds ?? [];
  const domains = domainIds.map((id) => getDomainCatalog(id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const family = familyFor(profile);
  const sections = sectionsFor(proposal);
  const fallbackSections = productType?.baselineModules.map((id) => ({
    id,
    title: getBaselineModuleLabel(id),
    description: visualDescription(productType.description),
    status: "proposed" as const,
    source: "product_baseline" as const,
  })) ?? [];
  const composedSections = sections.length > 0 ? sections : fallbackSections;
  const brandingLabel = profile?.brandingMode === "existing_logo"
    ? "Logo existant à intégrer"
    : profile?.brandingMode === "create_logo" ? "Création de logo à prévoir" : "Identité visuelle à définir";
  const domainLabels = domains.map((domain) => domain.label);
  const roles = plan.roles.filter((role) => role.enabled).flatMap((role) => {
    const label = visualLabel(role.label);
    if (!label) return [];
    return [{
      id: role.id,
      label,
      description: visualDescription(role.description),
      access: role.access,
      permissions: [...role.permissions],
      status: "proposed" as const,
    }];
  });
  const mood = family === "hybrid"
    ? [...new Set(domainIds.map((id) => domainFamily[id]).filter((item): item is ScreenSevenVisualFamily => Boolean(item)))].map((item) => visualMoods[item]).join(" ")
    : visualMoods[family];
  const projectContext = [
    proposal.description,
    proposal.problem,
    proposal.objective,
    proposal.operatingPrinciple,
    ...proposal.components.filter((component) => component.status !== "rejected").map((component) => component.title + " : " + component.description),
  ].filter(Boolean).join(" ").slice(0, 5000);
  const rawProjectName = normalizeVisualText(profile?.projectName || proposal.title || "");
  const projectNameValid = rawProjectName.length >= 3 && rawProjectName.length <= 80 &&
    !/[.!?;]/.test(rawProjectName) &&
    !/^(?:je veux|nous voulons|j'aimerais|j’aimerais|ce que je veux|mon objectif)\\b/i.test(rawProjectName);
  const projectName = projectNameValid ? rawProjectName : "Projet personnalisé";
  const projectSpecificBrief = [
    `Projet : ${projectName}.`,
    `Nature : ${productType?.label || "à déduire du dossier"}.`,
    `Contexte réel : ${projectContext || "à déduire des choix et composants du dossier"}.`,
    "Créer une direction artistique originale qui représente précisément ce projet, ses utilisateurs, son environnement et ses usages. Ne pas le transformer en tableau de bord générique et ne pas ajouter de fonctions, chiffres, marques, textes ou objets non demandés.",
    "Ne jamais recopier une phrase du récit client comme titre de page, libellé de navigation ou nom de fonctionnalité. Les libellés d'interface doivent être des intitulés fonctionnels courts, uniquement déduits des besoins confirmés. Le récit complet sert au contexte, pas au texte affiché.",
  ].join(" ");
  const assets = family === "hybrid"
    ? [...new Set(domainIds.flatMap((id) => assetBriefs[domainFamily[id] ?? "general"]))]
    : family === "general"
      ? [projectSpecificBrief, "Créer des visuels spécifiques au contexte décrit, avec des éléments visuels reconnaissables de cette activité ; si le domaine est inhabituel, privilégier une interprétation fidèle du brief plutôt que des images génériques."]
      : assetBriefs[family];
  return {
    projectName,
    projectNameValid,
    productTypeId,
    productTypeLabel: productType?.label ?? "Solution à préciser",
    family,
    domainLabels,
    navigationStyle: profile?.navigationStyle ?? "not_applicable",
    palette,
    visualMood: family === "general" ? projectSpecificBrief : mood,
    heroTitle: projectName,
    heroDescription: shortHeroDescription(proposal, projectName),
    heroAction: family === "education" ? "Découvrir le parcours" : defaultAction(productTypeId),
    sections: composedSections,
    roles,
    assetBriefs: assets,
    brandingLabel,
    projectContext,
    visualPrompt: projectSpecificBrief,
    dataNotice: proposal.unresolvedPoints.length > 0
      ? "Des points restent à confirmer. Les éléments proposés ne deviennent pas des décisions tant que le client ne les a pas validés."
      : "Les fonctions acceptées proviennent du dossier. Les éléments proposés restent identifiés comme suggestions. Les données affichées sont des exemples de présentation, pas des données réelles.",
  };
}
