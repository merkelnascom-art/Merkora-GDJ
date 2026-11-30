import type { Project } from "./project-types";

export type VisualFamily =
  | "commerce" | "education" | "gaming" | "health" | "finance"
  | "logistics" | "real_estate" | "hospitality" | "community"
  | "public_service" | "creative" | "agriculture" | "sport"
  | "operations" | "digital" | "general" | "hybrid";

export type VisualRole = {
  label: string;
  status: "proposed";
  reason: string;
};

export type VisualSection = {
  id: string;
  title: string;
  description: string;
  source: "client_recommendation" | "merKora_structure";
};

export type UniversalVisualStudioSpec = {
  projectTitle: string;
  family: VisualFamily;
  detectedFamilies: Exclude<VisualFamily, "hybrid" | "general">[];
  familyLabel: string;
  visualMood: string;
  navigationStyle: "topbar" | "sidebar" | "immersive" | "adaptive";
  primaryAction: string;
  heroTitle: string;
  heroDescription: string;
  sections: VisualSection[];
  roles: VisualRole[];
  assetBriefs: string[];
  confidence: "high" | "medium" | "low";
  dataNotice: string;
};

type FamilyProfile = {
  id: Exclude<VisualFamily, "hybrid" | "general">;
  label: string;
  patterns: RegExp[];
  mood: string;
  navigation: UniversalVisualStudioSpec["navigationStyle"];
  action: string;
  assets: string[];
  sections: Array<{ title: string; description: string }>;
};

const FAMILY_PROFILES: FamilyProfile[] = [
  {
    id: "commerce", label: "Commerce et vente",
    patterns: [/boutique|magasin|commerce|vente en ligne|e-?commerce|catalogue produit|panier|commande|grossiste|pâtisserie|patisserie|gâteau|gateau|restaurant|pharmacie|artisanat|livraison de produit/i],
    mood: "Identité de marque expressive, photographie produit généreuse et parcours d'achat rassurant.",
    navigation: "topbar", action: "Découvrir le catalogue",
    assets: ["Photographies authentiques des produits, prises de vue gourmandes ou packshots selon l'activité.", "Visuels de livraison, de boutique ou de fabrication uniquement si ces services sont confirmés."],
    sections: [{ title: "Catalogue", description: "Produits, catégories, variantes et détails fournis ou à compléter par le client." }, { title: "Commande", description: "Sélection, panier et étapes de commande adaptées au fonctionnement choisi." }, { title: "Suivi", description: "État des commandes et informations de retrait ou de livraison." }],
  },
  {
    id: "education", label: "Éducation, apprentissage et orientation",
    patterns: [/orientation|étudiant|etudiant|élève|eleve|apprenant|formation|école|ecole|cours en ligne|quiz|test d'aptitude|métier|metier|apprentissage|e-learning/i],
    mood: "Design pédagogique clair, progression visible et illustrations humaines chaleureuses.",
    navigation: "topbar", action: "Commencer le parcours",
    assets: ["Photographies ou illustrations de personnes apprenant, explorant des métiers ou utilisant des ressources.", "Illustrations de progression, de compétences et de parcours sans résultats fictifs."],
    sections: [{ title: "Mon parcours", description: "Profil, objectifs et progression de l'apprenant." }, { title: "Tests et activités", description: "Questionnaires, exercices et retours explicatifs." }, { title: "Explorer", description: "Ressources, compétences, métiers ou formations selon le projet." }],
  },
  {
    id: "gaming", label: "Jeux vidéo et divertissement interactif",
    patterns: [/jeu vidéo|jeu video|gaming|gameplay|joueur|joueurs|quête|quete|niveau|personnage|avatar|multijoueur|jeu mobile|jeu 3d/i],
    mood: "Univers immersif, direction artistique forte, contrastes cinématographiques et interface ludique.",
    navigation: "immersive", action: "Jouer maintenant",
    assets: ["Illustrations originales de personnages, environnements, objets et scènes correspondant à l'univers décrit.", "Icônes de missions, niveaux, inventaire et progression adaptées au gameplay."],
    sections: [{ title: "Univers et missions", description: "Présentation des mondes, objectifs et quêtes confirmés." }, { title: "Personnage et progression", description: "Profil, capacités et progression du joueur." }, { title: "Communauté et classement", description: "Fonctions sociales ou compétitives uniquement si demandées." }],
  },
  {
    id: "health", label: "Santé, médical et bien-être",
    patterns: [/santé|sante|médical|medical|clinique|hôpital|hopital|patient|médecin|medecin|infirmier|laboratoire|pharmacie|soin|dossier médical/i],
    mood: "Interface apaisante, sobre et hautement lisible, avec hiérarchie claire et confiance.",
    navigation: "sidebar", action: "Accéder à mon espace",
    assets: ["Visuels professionnels de soins ou d'équipements adaptés au contexte confirmé.", "Icônes neutres pour rendez-vous, dossiers et suivi ; aucune donnée patient réelle dans la maquette."],
    sections: [{ title: "Rendez-vous", description: "Prise, consultation et suivi des rendez-vous selon les rôles." }, { title: "Dossiers et suivi", description: "Informations de démonstration, accès contrôlés et statuts explicites." }, { title: "Espace professionnel", description: "Outils réservés aux personnels autorisés." }],
  },
  {
    id: "finance", label: "Finance et gestion financière",
    patterns: [/finance|financier|comptabilité|comptabilite|trésorerie|tresorerie|portefeuille|transfert d'argent|paiement|facturation|facture|budget|crédit|credit|microfinance|transaction/i],
    mood: "Design précis et rassurant, chiffres alignés, états explicites et visualisation maîtrisée.",
    navigation: "sidebar", action: "Consulter les opérations",
    assets: ["Graphiques de démonstration clairement identifiés comme fictifs.", "Illustrations sobres pour paiements, factures et mouvements ; aucun solde réel inventé."],
    sections: [{ title: "Vue financière", description: "Indicateurs et périodes à alimenter avec des données vérifiées." }, { title: "Opérations", description: "Historique, statuts et justificatifs selon les autorisations." }, { title: "Rapports", description: "Synthèses et exports adaptés aux besoins confirmés." }],
  },
  {
    id: "logistics", label: "Transport, livraison et logistique",
    patterns: [/transport|logistique|livraison|colis|expédition|expedition|flotte|véhicule|vehicule|chauffeur|trajet|entrepôt|entrepot|stockage|coursier/i],
    mood: "Interface opérationnelle, cartes lisibles, statuts visibles et actions rapides sur mobile.",
    navigation: "sidebar", action: "Suivre une opération",
    assets: ["Cartes schématiques et illustrations de véhicules ou colis correspondant au service.", "Pictogrammes de statuts, étapes et itinéraires ; positions cartographiques simulées si nécessaire."],
    sections: [{ title: "Opérations", description: "Missions, commandes ou expéditions et leurs statuts." }, { title: "Suivi", description: "Itinéraires, étapes et événements à connecter aux sources réelles plus tard." }, { title: "Équipe et ressources", description: "Véhicules, agents ou stocks selon le dossier." }],
  },
  {
    id: "real_estate", label: "Immobilier et construction",
    patterns: [/immobilier|immobilière|immobiliere|logement|location|propriété|propriete|terrain|chantier|construction|bâtiment|batiment|promoteur|maison à vendre/i],
    mood: "Présentation éditoriale premium, grandes photographies et fiches structurées.",
    navigation: "topbar", action: "Explorer les biens",
    assets: ["Photographies d'architecture, d'intérieurs ou de chantiers adaptées au type de bien.", "Plans et cartes illustratifs identifiés comme exemples tant qu'ils ne proviennent pas du client."],
    sections: [{ title: "Catalogue et annonces", description: "Biens, projets, caractéristiques et disponibilités." }, { title: "Détails et visites", description: "Fiches complètes et parcours de demande ou réservation." }, { title: "Suivi des dossiers", description: "Échanges, documents et étapes de traitement." }],
  },
  {
    id: "hospitality", label: "Hôtellerie, restauration et événements",
    patterns: [/hôtel|hotel|hébergement|hebergement|restaurant|réservation|reservation|événement|evenement|traiteur|voyage|tourisme|menu|chambre/i],
    mood: "Ambiance immersive et accueillante, photographie d'expérience et réservation simple.",
    navigation: "topbar", action: "Réserver",
    assets: ["Photographies de lieux, plats, chambres ou événements cohérentes avec l'offre.", "Visuels de calendrier et de disponibilité ; les disponibilités réelles restent à connecter."],
    sections: [{ title: "Découvrir l'offre", description: "Services, lieux, menus ou expériences." }, { title: "Réservation", description: "Dates, disponibilités et préférences à confirmer." }, { title: "Mon séjour ou événement", description: "Récapitulatif et suivi des demandes." }],
  },
  {
    id: "community", label: "Communauté et réseau",
    patterns: [/communauté|communaute|réseau social|reseau social|membres|association|ong|forum|entraide|club|adhésion|adhesion|bénévole|benevole/i],
    mood: "Interface humaine, participative et accessible, centrée sur les profils et les échanges.",
    navigation: "topbar", action: "Rejoindre la communauté",
    assets: ["Portraits ou avatars illustratifs et photographies d'activités communautaires.", "Illustrations d'événements et d'échanges ; profils fictifs clairement signalés."],
    sections: [{ title: "Communauté", description: "Membres, groupes et espaces d'échange." }, { title: "Activités", description: "Événements, publications et participations." }, { title: "Espace personnel", description: "Profil, préférences et contributions." }],
  },
  {
    id: "public_service", label: "Services publics et institutions",
    patterns: [/administration publique|mairie|commune|ministère|ministere|service public|état civil|etat civil|institution|collectivité|collectivite|démarche administrative|demarche administrative/i],
    mood: "Design institutionnel, neutralité, accessibilité et parcours de démarches très explicites.",
    navigation: "topbar", action: "Effectuer une démarche",
    assets: ["Photographies institutionnelles ou de lieux publics, avec validation de leur provenance.", "Pictogrammes de démarches, documents et étapes administratives."],
    sections: [{ title: "Services et démarches", description: "Démarches, pièces et étapes selon le service." }, { title: "Suivi des demandes", description: "Références et statuts de dossier de démonstration." }, { title: "Informations pratiques", description: "Horaires, contacts et documents validés." }],
  },
  {
    id: "creative", label: "Création, médias et communication",
    patterns: [/design|graphisme|graphique|création visuelle|creation visuelle|photographie|vidéo|video|musique|studio|portfolio|agence créative|agence creative|marque|communication|publicité|publicite/i],
    mood: "Direction artistique affirmée, compositions éditoriales et médias mis en valeur.",
    navigation: "topbar", action: "Découvrir les créations",
    assets: ["Visuels de portfolio, photographie, vidéo ou créations graphiques selon le brief.", "Vignettes de projets et aperçus de supports, sans logos de marques tierces non autorisés."],
    sections: [{ title: "Portfolio et créations", description: "Projets, réalisations et médias." }, { title: "Services", description: "Prestations et processus de demande." }, { title: "Contact et validation", description: "Brief, retours et suivi des livrables." }],
  },
  {
    id: "agriculture", label: "Agriculture et environnement",
    patterns: [/agriculture|agricole|élevage|elevage|ferme|culture vivrière|culture vivriere|récolte|recolte|irrigation|pêche|peche|environnement|déchet|dechet|recyclage/i],
    mood: "Interface naturelle et pratique, visuels de terrain et données faciles à consulter sur mobile.",
    navigation: "sidebar", action: "Voir les activités",
    assets: ["Photographies de cultures, élevages, équipements ou milieux naturels adaptés au projet.", "Cartes de parcelles ou schémas de suivi clairement illustratifs."],
    sections: [{ title: "Activités de terrain", description: "Parcelles, cultures, élevages ou interventions." }, { title: "Suivi et ressources", description: "Calendrier, stocks, météo ou équipements selon les besoins." }, { title: "Résultats", description: "Récoltes, opérations et indicateurs à alimenter par des données réelles." }],
  },
  {
    id: "sport", label: "Sport et activités physiques",
    patterns: [/sport|football|basketball|tennis|fitness|musculation|athlète|athlete|club sportif|compétition|competition|tournoi|entraînement|entrainement/i],
    mood: "Interface énergique, photographie d'action, progression et calendrier mis en évidence.",
    navigation: "topbar", action: "Voir les activités",
    assets: ["Photographies sportives cohérentes avec la discipline et les publics concernés.", "Illustrations de calendriers, équipes et performances sans statistiques inventées."],
    sections: [{ title: "Activités et calendrier", description: "Séances, événements, compétitions ou réservations." }, { title: "Membres et équipes", description: "Profils, inscriptions et responsabilités." }, { title: "Résultats et progression", description: "Données et historiques à confirmer." }],
  },
  {
    id: "operations", label: "Organisation et opérations",
    patterns: [/personnel|employé|employe|ressources humaines|présence|presence|pointage|retard|tâche|tache|stock|inventaire|caisse|erp|crm|gestion interne|planning|maintenance/i],
    mood: "Interface structurée, densité maîtrisée, navigation latérale et actions métier rapides.",
    navigation: "sidebar", action: "Ouvrir le tableau de bord",
    assets: ["Illustrations discrètes d'équipes, d'équipements et de lieux de travail.", "Graphiques de démonstration et pictogrammes de tâches, stocks ou présences."],
    sections: [{ title: "Tableau de bord", description: "Vue synthétique des activités et points d'attention." }, { title: "Gestion quotidienne", description: "Opérations, dossiers et tâches selon les rôles." }, { title: "Historique et rapports", description: "Actions, contrôles et résultats." }],
  },
  {
    id: "digital", label: "Produit numérique",
    patterns: [/application|plateforme|site web|logiciel|saas|portail|espace numérique|espace numerique|interface web|outil en ligne/i],
    mood: "Design produit contemporain, composants cohérents et navigation claire.",
    navigation: "adaptive", action: "Découvrir le produit",
    assets: ["Illustrations produit, captures de fonctionnalités et icônes cohérentes avec le cas d'usage.", "Visuels spécifiques issus du brief lorsque des références ou fichiers sont fournis."],
    sections: [{ title: "Accueil", description: "Promesse et parcours principal du produit." }, { title: "Espace utilisateur", description: "Fonctions, contenus et données propres au profil." }, { title: "Assistance", description: "Aide et accompagnement." }],
  },
];

function sourceText(project: Project): string {
  const discovery = project.discovery;
  return [
    project.title, project.problem, project.desiredOutcome,
    ...project.recommendations.flatMap((item) => [item.title, item.description, item.reason, ...(item.requestedFeatures ?? [])]),
    ...(discovery?.understood ?? []),
    ...(discovery?.questions ?? []),
    ...(discovery?.recommendations ?? []).flatMap((item) => [item.title, item.description, item.reason]),
  ].join(" ").toLocaleLowerCase("fr");
}

function familyMatches(project: Project): FamilyProfile[] {
  const text = sourceText(project);
  return FAMILY_PROFILES.filter((profile) => profile.patterns.some((pattern) => pattern.test(text)));
}

function uniqueSections(project: Project, profiles: FamilyProfile[]): VisualSection[] {
  const recommendations = project.recommendations.map((item) => ({
    id: item.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    title: item.title,
    description: item.description,
    source: "client_recommendation" as const,
  }));
  const generatedSections = profiles.flatMap((profile) => profile.sections.map((item) => ({
    id: item.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    ...item,
    source: "merKora_structure" as const,
  })));
  // Hybrid projects combine client recommendations with the structures needed
  // by each detected family instead of being forced into one template.
  const sections = profiles.length > 1
    ? [...recommendations, ...generatedSections]
    : recommendations.length > 0 ? recommendations : generatedSections;
  const unique = new Map<string, VisualSection>();
  for (const section of sections) if (section.id && !unique.has(section.id)) unique.set(section.id, section);
  return [...unique.values()].slice(0, 12);
}

function proposedRoles(project: Project): VisualRole[] {
  const text = sourceText(project);
  const rolePatterns: Array<{ label: string; patterns: RegExp[]; reason: string }> = [
    { label: "Administrateur", patterns: [/administrateur|admin|direction|directeur|responsable principal/i], reason: "Rôle à confirmer à partir des responsabilités de gestion évoquées." },
    { label: "Personnel / équipe", patterns: [/employé|employe|personnel|équipe|equipe|agent|collaborateur|enseignant|livreur/i], reason: "Un rôle opérationnel est suggéré par les personnes mentionnées." },
    { label: "Client / utilisateur", patterns: [/client|utilisateur|visiteur|patient|apprenant|étudiant|etudiant|joueur|membre/i], reason: "Un espace destiné aux utilisateurs est suggéré par le parcours décrit." },
    { label: "Partenaire / prestataire", patterns: [/partenaire|prestataire|fournisseur|commerçant|commercant/i], reason: "Un rôle externe est suggéré par les relations mentionnées." },
  ];
  const roles = rolePatterns.filter((role) => role.patterns.some((pattern) => pattern.test(text)))
    .map((role) => ({ label: role.label, status: "proposed" as const, reason: role.reason }));
  return roles.length > 0 ? roles : [{ label: "Profil principal à définir", status: "proposed", reason: "Les rôles ne sont pas encore suffisamment documentés dans le dossier." }];
}

export function buildUniversalVisualStudioSpec(project: Project): UniversalVisualStudioSpec {
  const profiles = familyMatches(project);
  const detectedFamilies = profiles.map((profile) => profile.id);
  const family: VisualFamily = detectedFamilies.length > 1 ? "hybrid" : detectedFamilies[0] ?? "general";
  const primary = profiles[0];
  const sections = uniqueSections(project, profiles);
  const confidence: UniversalVisualStudioSpec["confidence"] =
    profiles.length > 1 || project.recommendations.length >= 2 ? "high" :
    profiles.length === 1 || project.problem.trim().length > 45 ? "medium" : "low";
  const roles = proposedRoles(project);
  const assetBriefs = profiles.length > 0
    ? [...new Set(profiles.flatMap((profile) => profile.assets))]
    : ["Choisir des visuels après clarification de l'activité, du public et de l'ambiance souhaitée."];
  const labels = profiles.map((profile) => profile.label);
  return {
    projectTitle: project.title.trim() || "Votre projet",
    family,
    detectedFamilies,
    familyLabel: family === "hybrid" ? labels.join(" + ") : primary?.label ?? "Projet à préciser",
    visualMood: family === "hybrid" ? profiles.map((profile) => profile.mood).join(" ") : primary?.mood ?? "Direction visuelle neutre à préciser avec le client.",
    navigationStyle: family === "hybrid" ? "adaptive" : primary?.navigation ?? "adaptive",
    primaryAction: family === "hybrid" ? "Découvrir les espaces" : primary?.action ?? "Découvrir le projet",
    heroTitle: project.title.trim() || "Votre projet",
    heroDescription: project.desiredOutcome.trim() || project.problem.trim() || "Présentation à préciser à partir des réponses du client.",
    sections: sections.length > 0 ? sections : [{ id: "parcours-principal", title: "Parcours principal", description: "Une première structure à préciser avec le client.", source: "merKora_structure" }],
    roles,
    assetBriefs,
    confidence,
    dataNotice: confidence === "low"
      ? "Certains éléments de cette maquette sont des propositions de structure à confirmer. Aucun rôle ni contenu métier n'est considéré comme validé."
      : "Les espaces et contenus proposés restent soumis à la vérification du client. Les données de démonstration ne représentent pas des données réelles.",
  };
}
