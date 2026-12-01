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
  const sections: ScreenSevenVisualSection[] = proposal.components
    .filter((component) => component.status !== "rejected")
    .map((component) => ({
      id: component.id,
      title: component.title,
      description: component.description,
      status: component.status === "accepted" ? "accepted" : component.status === "modified" ? "modified" : "proposed",
      source: component.source === "validated_definition" || component.source === "project_evidence"
        ? "client_definition"
        : component.source === "catalog_suggestion" ? "domain_catalog" : "product_baseline",
    }));
  const profile = proposal.productProfile;
  if (profile) {
    const product = getProductType(profile.productTypeId);
    product?.baselineModules.forEach((id) => sections.push({
      id,
      title: getBaselineModuleLabel(id),
      description: product.description,
      status: "proposed",
      source: "product_baseline",
    }));
    buildHybridDomainComposition(profile.domainIds).modules.forEach((module) => sections.push({
      id: module.id,
      title: module.label,
      description: module.description,
      status: "proposed",
      source: "domain_catalog",
    }));
  }
  const unique = new Map<string, ScreenSevenVisualSection>();
  for (const section of sections) {
    const key = section.title.trim().toLocaleLowerCase("fr");
    if (key && !unique.has(key)) unique.set(key, section);
  }
  return [...unique.values()].slice(0, 24);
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
    description: productType.description,
    status: "proposed" as const,
    source: "product_baseline" as const,
  })) ?? [];
  const composedSections = sections.length > 0 ? sections : fallbackSections;
  const brandingLabel = profile?.brandingMode === "existing_logo"
    ? "Logo existant à intégrer"
    : profile?.brandingMode === "create_logo" ? "Création de logo à prévoir" : "Identité visuelle à définir";
  const domainLabels = domains.map((domain) => domain.label);
  const roles = plan.roles.filter((role) => role.enabled).map((role) => ({
    id: role.id,
    label: role.label,
    description: role.description,
    access: role.access,
    permissions: [...role.permissions],
    status: "proposed" as const,
  }));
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
  const projectSpecificBrief = [
    `Projet : ${profile?.projectName || proposal.title || "Projet du client"}.`,
    `Nature : ${productType?.label || "à déduire du dossier"}.`,
    `Contexte réel : ${projectContext || "à déduire des choix et composants du dossier"}.`,
    "Créer une direction artistique originale qui représente précisément ce projet, ses utilisateurs, son environnement et ses usages. Ne pas le transformer en tableau de bord générique et ne pas ajouter de fonctions, chiffres, marques, textes ou objets non demandés.",
  ].join(" ");
  const assets = family === "hybrid"
    ? [...new Set(domainIds.flatMap((id) => assetBriefs[domainFamily[id] ?? "general"]))]
    : family === "general"
      ? [projectSpecificBrief, "Créer des visuels spécifiques au contexte décrit, avec des éléments visuels reconnaissables de cette activité ; si le domaine est inhabituel, privilégier une interprétation fidèle du brief plutôt que des images génériques."]
      : assetBriefs[family];
  return {
    projectName: profile?.projectName.trim() || proposal.title || "Votre projet",
    productTypeId,
    productTypeLabel: productType?.label ?? "Solution à préciser",
    family,
    domainLabels,
    navigationStyle: profile?.navigationStyle ?? "not_applicable",
    palette,
    heroTitle: profile?.projectName.trim() || proposal.title || "Votre projet",
    heroDescription: proposal.description || proposal.objective || "Une proposition visuelle construite à partir du dossier.",
    heroAction: family === "education" ? "Découvrir le parcours" : defaultAction(productTypeId),
    sections: composedSections,
    roles,
    assetBriefs: assets,
    brandingLabel,
    projectContext,
    visualPrompt: projectSpecificBrief,
    visualMood: family === "general" ? projectSpecificBrief : mood,
    dataNotice: proposal.unresolvedPoints.length > 0
      ? "Des points restent à confirmer. Les éléments proposés ne deviennent pas des décisions tant que le client ne les a pas validés."
      : "Les fonctions acceptées proviennent du dossier. Les éléments proposés restent identifiés comme suggestions. Les données affichées sont des exemples de présentation, pas des données réelles.",
  };
}
