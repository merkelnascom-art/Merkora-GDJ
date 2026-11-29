/**
 * MerKora GDJ — catalogue tarifaire maître.
 *
 * Les références marché sont des repères internes de positionnement, pas des
 * promesses de prix universelles. Les montants MerKora de cette reconstruction
 * portent le statut "reconstructed" ; les historiques récupérés sont marqués
 * "historical-recovered". Aucun devis ne doit être débité sans acceptation.
 */
export type TariffStatus = "historical-recovered" | "reconstructed";
export type BillingAudience = "client" | "internal";
export type TariffTier = "low" | "medium" | "high";

export interface TierPrice {
  marketLowXof: number;
  marketMidXof: number;
  marketHighXof: number;
  merkoraXof: number;
}

export interface TariffItem {
  code: string;
  domain: string;
  category: string;
  name: string;
  description: string;
  status: TariffStatus;
  billingAudience: BillingAudience;
  tiers: Record<TariffTier, TierPrice>;
  billingUnit: "project" | "module" | "month" | "year" | "usage";
  includes: string[];
  excludes: string[];
}

const p = (low: number, mid: number, high: number, price: number): TierPrice => ({
  marketLowXof: low, marketMidXof: mid, marketHighXof: high, merkoraXof: price,
});
const tiers = (base: number): Record<TariffTier, TierPrice> => ({
  low: p(base * 2, base * 3, base * 4, base),
  medium: p(base * 2, base * 3, base * 4, Math.round(base * 1.35)),
  high: p(base * 2, base * 3, base * 4, Math.round(base * 1.75)),
});
const item = (
  code: string, domain: string, category: string, name: string, base: number,
  billingUnit: TariffItem["billingUnit"] = "project",
  billingAudience: BillingAudience = "client",
): TariffItem => ({
  code, domain, category, name,
  description: `${name} — prestation MerKora configurable selon le périmètre validé.`,
  status: "reconstructed",
  billingAudience,
  tiers: tiers(base),
  billingUnit,
  includes: ["Cadrage du périmètre convenu", "Configuration correspondant au niveau choisi", "Vérification fonctionnelle de base"],
  excludes: ["Fonctionnalités non prévues au devis", "Frais fournisseur exceptionnels non approuvés"],
});

const recovered = (
  code: string, domain: string, category: string, name: string,
  min: number, max: number,
): TariffItem => ({
  code, domain, category, name,
  description: `${name} — fourchette tarifaire historique retrouvée, à conserver comme référence.`,
  status: "historical-recovered",
  billingAudience: "client",
  tiers: {
    essential: p(min, Math.round((min + max) / 2), max, min),
    standard: p(min, Math.round((min + max) / 2), max, Math.round((min + max) / 2)),
    advanced: p(min, Math.round((min + max) / 2), max, max),
  },
  billingUnit: "project",
  includes: ["Périmètre à préciser dans le devis"],
  excludes: ["Options et extensions non mentionnées au devis"],
});

/**
 * Catalogue initial de reconstruction : 100+ portes d'entrée métiers.
 * Les prix reconstruits sont des propositions de travail à contrôler avant
 * activation commerciale dans le PCTD ; ils ne sont pas présentés comme les
 * anciens montants exacts choisis par le fondateur.
 */
const reconstructed: TariffItem[] = [
  // Présence en ligne, contenus et communication
  item("WEB-001","Web & présence","Sites web","Site vitrine",20000),
  item("WEB-002","Web & présence","Sites web","Site professionnel",25000),
  item("WEB-003","Web & présence","Sites web","Site institutionnel",30000),
  item("WEB-004","Web & présence","Sites web","Site corporate",35000),
  item("WEB-005","Web & présence","Contenus","Blog / média",20000),
  item("WEB-006","Web & présence","Catalogue","Site catalogue",20000),
  item("WEB-007","Web & présence","Commerce","Boutique e-commerce",30000),
  item("WEB-008","Web & présence","Commerce","Marketplace multi-vendeurs",60000),
  item("WEB-009","Web & présence","Réservation","Site de réservation",15000),
  item("WEB-010","Web & présence","Référencement","Annuaire professionnel",40000),
  item("WEB-011","Web & présence","Portails","Portail public",30000),
  item("WEB-012","Web & présence","Portails","Portail privé / extranet",35000),
  item("WEB-013","Web & présence","Communication","Landing page",10000),
  item("WEB-014","Web & présence","Communication","Portfolio professionnel",15000),
  item("WEB-015","Web & présence","Communication","Site événementiel",15000),
  // Applications, logiciels et gestion
  item("APP-001","Applications","Applications web","Application web simple",50000),
  item("APP-002","Applications","Applications web","Application web professionnelle",75000),
  item("APP-003","Applications","Applications mobiles","Application mobile simple",50000),
  item("APP-004","Applications","Applications mobiles","Application mobile métier",90000),
  item("APP-005","Applications","Logiciels métiers","Logiciel métier personnalisé",60000),
  item("APP-006","Applications","Gestion","Application de gestion",60000),
  item("APP-007","Applications","Gestion","ERP adapté",100000),
  item("APP-008","Applications","Gestion","CRM adapté",50000),
  item("APP-009","Applications","Gestion","Gestion de stock",35000),
  item("APP-010","Applications","Gestion","Gestion commerciale",50000),
  item("APP-011","Applications","Gestion","Gestion financière",50000),
  item("APP-012","Applications","Gestion","Facturation et caisse",30000),
  item("APP-013","Applications","Gestion","Gestion des ressources humaines",50000),
  item("APP-014","Applications","Gestion","Gestion de projets et tâches",35000),
  item("APP-015","Applications","Gestion","Gestion documentaire",30000),
  item("APP-016","Applications","Gestion","Gestion de parc matériel",35000),
  item("APP-017","Applications","Gestion","Gestion multi-sites",75000),
  item("APP-018","Applications","Gestion","Tableau de bord décisionnel",40000),
  // Éducation et formation
  item("EDU-001","Éducation","Établissements","Gestion de centre de formation",50000),
  item("EDU-002","Éducation","Apprentissage","Plateforme e-learning",60000),
  item("EDU-003","Éducation","Apprentissage","Cours et contenus en ligne",30000),
  item("EDU-004","Éducation","Évaluation","Tests et examens en ligne",35000),
  item("EDU-005","Éducation","Orientation","Orientation scolaire et professionnelle",50000),
  item("EDU-006","Éducation","Suivi","Suivi des apprenants",30000),
  item("EDU-007","Éducation","Suivi","Gestion des enseignants",30000),
  item("EDU-008","Éducation","Administration","Portail parents / apprenants",35000),
  // Santé et bien-être
  item("HLT-001","Santé","Établissements","Gestion de cabinet",50000),
  item("HLT-002","Santé","Établissements","Gestion de clinique",90000),
  item("HLT-003","Santé","Patients","Dossier patient",50000),
  item("HLT-004","Santé","Rendez-vous","Prise de rendez-vous médicaux",20000),
  item("HLT-005","Santé","Pharmacie","Gestion de pharmacie",50000),
  item("HLT-006","Santé","Laboratoire","Gestion de laboratoire",60000),
  item("HLT-007","Santé","Suivi","Suivi de soins",40000),
  // Commerce, distribution et restauration
  item("COM-001","Commerce","Points de vente","POS / caisse",30000),
  item("COM-002","Commerce","Distribution","Gestion de grossiste",50000),
  item("COM-003","Commerce","Distribution","Gestion de détaillant",30000),
  item("COM-004","Commerce","Réseaux","Gestion de réseau de revendeurs",50000),
  item("COM-005","Commerce","Fidélité","Fidélisation et points",25000),
  item("COM-006","Commerce","Restauration","Gestion de restaurant",45000),
  item("COM-007","Commerce","Restauration","Commande et livraison de repas",40000),
  item("COM-008","Commerce","Restauration","Menu numérique / QR",10000),
  // Finance, assurance et comptabilité
  item("FIN-001","Finance","Comptabilité","Comptabilité simplifiée",35000),
  item("FIN-002","Finance","Trésorerie","Suivi de trésorerie",30000),
  item("FIN-003","Finance","Paiements","Suivi des paiements",25000),
  item("FIN-004","Finance","Crédit","Gestion de prêts et échéances",40000),
  item("FIN-005","Finance","Assurance","Gestion de contrats d'assurance",50000),
  item("FIN-006","Finance","Budgets","Budgets et prévisions",35000),
  // Immobilier et construction
  item("REA-001","Immobilier","Gestion immobilière","Plateforme de gestion immobilière",80000),
  item("REA-002","Immobilier","Locations","Gestion locative",40000),
  item("REA-003","Immobilier","Transactions","Annonces immobilières",30000),
  item("REA-004","Immobilier","Construction","Suivi de chantier",50000),
  item("REA-005","Immobilier","Patrimoine","Gestion de patrimoine",60000),
  item("REA-006","Immobilier","Réservations","Réservation de logements",30000),
  // Transport, logistique, douane et transit
  item("LOG-001","Transport & logistique","Transport","Gestion de flotte",50000),
  item("LOG-002","Transport & logistique","Transport","Réservation de transport",30000),
  item("LOG-003","Transport & logistique","Livraison","Suivi de livraison",35000),
  item("LOG-004","Transport & logistique","Colis","Suivi de colis",30000),
  item("LOG-005","Transport & logistique","Entrepôts","Gestion d'entrepôt",45000),
  item("LOG-006","Transport & logistique","Transit","Gestion de transit",60000),
  item("LOG-007","Transport & logistique","Douane","Suivi des dossiers douaniers",50000),
  item("LOG-008","Transport & logistique","Maritime","Gestion de fret maritime",60000),
  item("LOG-009","Transport & logistique","Aérien","Gestion de fret aérien",60000),
  item("LOG-010","Transport & logistique","Distribution","Planification de tournées",35000),
  // Tourisme, hôtellerie et événementiel
  item("TOU-001","Tourisme & hôtellerie","Hébergement","Gestion hôtelière",50000),
  item("TOU-002","Tourisme & hôtellerie","Voyages","Agence de voyage",45000),
  item("TOU-003","Tourisme & hôtellerie","Tourisme","Catalogue touristique",25000),
  item("TOU-004","Tourisme & hôtellerie","Événementiel","Gestion d'événements",35000),
  item("TOU-005","Tourisme & hôtellerie","Billetterie","Billetterie et inscriptions",30000),
  // Agriculture, élevage et environnement
  item("AGR-001","Agriculture","Exploitations","Gestion d'exploitation agricole",45000),
  item("AGR-002","Agriculture","Production","Suivi de production",30000),
  item("AGR-003","Agriculture","Élevage","Gestion d'élevage",35000),
  item("AGR-004","Agriculture","Stocks","Stock agricole",25000),
  item("AGR-005","Agriculture","Commercialisation","Vente de produits agricoles",30000),
  item("AGR-006","Environnement","Collecte","Gestion de collecte des déchets",35000),
  // Industrie, artisanat et maintenance
  item("IND-001","Industrie & artisanat","Production","Suivi de production",50000),
  item("IND-002","Industrie & artisanat","Qualité","Contrôle qualité",35000),
  item("IND-003","Industrie & artisanat","Maintenance","Maintenance industrielle",45000),
  item("IND-004","Industrie & artisanat","Atelier","Gestion d'atelier",35000),
  item("IND-005","Industrie & artisanat","Artisanat","Catalogue d'artisans",20000),
  item("IND-006","Industrie & artisanat","Commandes","Gestion de commandes sur mesure",30000),
  // Services professionnels, juridique et administration
  item("PRO-001","Services professionnels","Cabinets","Gestion de cabinet",40000),
  item("PRO-002","Services professionnels","Juridique","Suivi de dossiers juridiques",45000),
  item("PRO-003","Services professionnels","Conseil","Gestion de missions de conseil",35000),
  item("PRO-004","Services professionnels","Rendez-vous","Agenda professionnel",15000),
  item("PRO-005","Services professionnels","Documents","Génération de documents",25000),
  item("PRO-006","Administration","Collectivités","Portail administratif",60000),
  item("PRO-007","Administration","Demandes","Gestion de demandes citoyennes",45000),
  // Associations, communautés et médias sociaux
  item("COMU-001","Communautés","Associations","Gestion d'association",30000),
  item("COMU-002","Communautés","Adhésions","Adhésions et cotisations",20000),
  item("COMU-003","Communautés","Communauté","Réseau communautaire privé",50000),
  item("COMU-004","Communautés","Dons","Collecte de dons",20000),
  item("COMU-005","Médias","Publication","Plateforme éditoriale",40000),
  item("COMU-006","Médias","Streaming","Portail vidéo / audio",60000),
  // Recrutement, emploi et ressources humaines
  item("HR-001","Emploi & RH","Recrutement","Portail de recrutement",40000),
  item("HR-002","Emploi & RH","Candidatures","Suivi des candidatures",25000),
  item("HR-003","Emploi & RH","Présence","Pointage et présence",35000),
  item("HR-004","Emploi & RH","Planning","Planning du personnel",25000),
  // Sécurité, contrôle d'accès et équipements
  item("SEC-001","Sécurité","Accès","Contrôle d'accès",40000),
  item("SEC-002","Sécurité","Présence","Pointage QR",20000),
  item("SEC-003","Sécurité","Présence","Pointage biométrique (logiciel)",35000),
  item("SEC-004","Sécurité","Traçabilité","Journal d'audit",25000),
  item("SEC-005","Sécurité","Incidents","Gestion d'incidents",30000),
  // Recherche, données et intelligence artificielle
  item("AI-001","IA & données","Assistants","Assistant IA métier",50000),
  item("AI-002","IA & données","Analyse","Analyse et rapports assistés par IA",40000),
  item("AI-003","IA & données","Recherche","Moteur de recherche interne",30000),
  item("AI-004","IA & données","Automatisation","Automatisation de processus",25000),
  item("AI-005","IA & données","Recommandation","Moteur de recommandations",50000),
  item("AI-006","IA & données","Extraction","Extraction de données de documents",35000),
  // Design, identité et expérience
  item("DSN-001","Design & expérience","Identité","Identité visuelle numérique",15000),
  item("DSN-002","Design & expérience","UI","Maquette UX/UI",20000),
  item("DSN-003","Design & expérience","Interface","Refonte d'interface",25000),
  item("DSN-004","Design & expérience","Design system","Système de composants",30000),

  // Hébergement, infrastructure et exploitation (facturation récurrente ou à l'usage)
  item("SUB-001","Abonnements","Offres","Essentiel",2500,"month"),
  item("SUB-002","Abonnements","Offres","Créateur",7500,"month"),
  item("SUB-003","Abonnements","Offres","Organisation",20000,"month"),
  item("SUB-004","Abonnements","Offres","Essentiel annuel",25000,"year"),
  item("SUB-005","Abonnements","Offres","Créateur annuel",75000,"year"),
  item("SUB-006","Abonnements","Offres","Organisation annuelle",200000,"year"),
  // Options contractuelles de l’espace Organisation
  item("ORG-001","Organisation","Places","Place collaborateur supplémentaire",1000,"month"),
  item("ORG-002","Organisation","Structure","Département supplémentaire",500,"month"),
  item("ORG-003","Organisation","Structure","Espace de travail supplémentaire",500,"month"),
  item("ORG-004","Organisation","Structure","Entité / filiale supplémentaire",2500,"month"),
  item("ORG-005","Organisation","Projets","Projet actif supplémentaire",1000,"month"),
  item("ORG-006","Organisation","Gouvernance","Export du journal d’audit",1000,"project"),
  item("ORG-007","Organisation","Documents","Espace documentaire supplémentaire",500,"month"),
  item("INF-001","Infrastructure","Domaines","Nom de domaine standard",5000,"year"),
  item("INF-002","Infrastructure","Domaines","Renouvellement de domaine",5000,"year"),
  item("INF-003","Infrastructure","Hébergement","Hébergement mutualisé",2500,"month"),
  item("INF-004","Infrastructure","Hébergement","Hébergement web renforcé",5000,"month"),
  item("INF-005","Infrastructure","Serveurs","Serveur applicatif",10000,"month"),
  item("INF-006","Infrastructure","Serveurs","Serveur dédié / VPS",15000,"month"),
  item("INF-007","Infrastructure","Bases de données","Base de données managée",5000,"month"),
  item("INF-008","Infrastructure","Stockage","Stockage supplémentaire",1000,"month"),
  item("INF-009","Infrastructure","Sauvegardes","Sauvegardes automatisées",1500,"month"),
  item("INF-010","Infrastructure","Sécurité","Certificat SSL et configuration",0,"year"),
  item("INF-011","Infrastructure","Sécurité","Surveillance et alertes",2500,"month"),
  item("INF-012","Infrastructure","Maintenance","Maintenance corrective légère",5000,"month"),
  item("INF-013","Infrastructure","Maintenance","Maintenance évolutive",10000,"month"),
  item("INF-014","Infrastructure","Déploiement","Mise en service initiale",5000),
  item("INF-015","Infrastructure","Déploiement","Migration d'hébergement",5000),
  item("API-001","Coûts internes fournisseurs","IA","Coût fournisseur IA / appels API",500,"usage","internal"),
  item("API-002","Coûts internes fournisseurs","Communication","Coût fournisseur SMS",10,"usage","internal"),
  item("API-003","Coûts internes fournisseurs","Communication","Coût fournisseur WhatsApp",25,"usage","internal"),
  item("API-004","Coûts internes fournisseurs","Communication","Coût fournisseur e-mails transactionnels",1,"usage","internal"),
  item("API-005","Coûts internes fournisseurs","Cartographie","Coût fournisseur cartographie",10,"usage","internal"),
  item("API-006","Coûts internes fournisseurs","Paiements","Coût fournisseur intégration de paiement",5000,"project","internal"),
  // Intégrations et modules transversaux
  item("INT-001","Intégrations","Communication","Intégration e-mail",5000,"module"),
  item("INT-002","Intégrations","Communication","Intégration WhatsApp (connecteur)",10000,"module"),
  item("INT-003","Intégrations","Paiements","Intégration paiement mobile",15000,"module"),
  item("INT-004","Intégrations","Cartographie","Intégration cartographique",10000,"module"),
  item("INT-005","Intégrations","Documents","Export PDF / Excel",5000,"module"),
  item("INT-006","Intégrations","Authentification","Authentification multi-rôles",10000,"module"),
  item("INT-007","Intégrations","API","Connexion API externe",15000,"module"),
  item("INT-008","Intégrations","QR","Génération et lecture QR",5000,"module"),
  item("INT-009","Intégrations","Notifications","Notifications internes",5000,"module"),
  item("INT-010","Intégrations","Automatisation","Webhooks et événements",10000,"module"),
  // Secteurs complémentaires du catalogue universel
  item("LEG-001","Juridique","Cabinets","Gestion de cabinet juridique",35000),
  item("LEG-002","Juridique","Dossiers","Suivi des dossiers et échéances",25000),
  item("LEG-003","Juridique","Documents","Gestion des actes et documents",20000),
  item("LEG-004","Juridique","Rendez-vous","Rendez-vous et consultations",15000),
  item("SPT-001","Sport","Clubs","Gestion de club sportif",25000),
  item("SPT-002","Sport","Compétitions","Gestion de compétition",30000),
  item("SPT-003","Sport","Inscriptions","Inscriptions et licences",15000),
  item("SPT-004","Sport","Installations","Réservation d’installations sportives",20000),
  item("CUL-001","Culture & arts","Événements","Gestion de programmation culturelle",25000),
  item("CUL-002","Culture & arts","Collections","Catalogue de collections",20000),
  item("CUL-003","Culture & arts","Billetterie","Billetterie culturelle",20000),
  item("CUL-004","Culture & arts","Artistes","Portail d’artistes",25000),
  item("ENE-001","Énergie & utilities","Clients","Gestion de clientèle énergie",40000),
  item("ENE-002","Énergie & utilities","Relevés","Relevés et consommation",30000),
  item("ENE-003","Énergie & utilities","Interventions","Suivi des interventions techniques",30000),
  item("ENE-004","Énergie & utilities","Facturation","Facturation de services",30000),
  item("MED-001","Médias & communication","Rédaction","Gestion de rédaction",25000),
  item("MED-002","Médias & communication","Publication","Publication multi-canal",20000),
  item("MED-003","Médias & communication","Campagnes","Gestion de campagnes",20000),
  item("MED-004","Médias & communication","Audience","Statistiques d’audience",15000),
  item("GOV-001","Gouvernance publique","Services","Portail de services publics",50000),
  item("GOV-002","Gouvernance publique","Registres","Registre administratif",35000),
  item("GOV-003","Gouvernance publique","Suivi","Suivi des demandes citoyennes",30000),
  item("GOV-004","Gouvernance publique","Transparence","Publication de données ouvertes",25000),
  item("AGR-007","Agriculture","Coopératives","Gestion de coopérative agricole",30000),
  item("AGR-008","Agriculture","Intrants","Gestion des intrants",20000),
  item("AGR-009","Agriculture","Traçabilité","Traçabilité des récoltes",25000),
  item("EDU-009","Éducation","Orientation","Gestion de parcours d’orientation",30000),
  item("EDU-010","Éducation","Certification","Gestion de certifications",25000),
  item("HLT-008","Santé","Téléconsultation","Parcours de téléconsultation",40000),
  item("HLT-009","Santé","Rendez-vous","Agenda de praticiens",20000),
  item("COM-009","Commerce","Fournisseurs","Gestion de fournisseurs",25000),
  item("COM-010","Commerce","Promotions","Gestion de promotions et coupons",15000),
  item("LOG-011","Transport & logistique","Parc","Maintenance de flotte",30000),
  item("LOG-012","Transport & logistique","Entretien","Planification d’entretien",20000),
];

const historical: TariffItem[] = [
  recovered("HST-WEB-001","Web & présence","Sites web","Site professionnel",50000,100000),
  recovered("HST-WEB-002","Web & présence","Contenus","Blog / média",40000,90000),
  recovered("HST-WEB-003","Web & présence","Catalogue","Site catalogue",40000,90000),
  recovered("HST-WEB-004","Web & présence","Commerce","E-commerce",60000,200000),
  recovered("HST-WEB-005","Web & présence","Réservation","Réservation",30000,80000),
  recovered("HST-WEB-006","Web & présence","Annuaire","Annuaire professionnel",80000,200000),
  recovered("HST-WEB-007","Web & présence","Portails","Portail",50000,100000),
  recovered("HST-APP-001","Applications","Applications web","Application web professionnelle",150000,400000),
  recovered("HST-APP-002","Applications","Applications mobiles","Application mobile simple",50000,100000),
  recovered("HST-REA-001","Immobilier","Gestion immobilière","Plateforme de gestion immobilière",200000,700000),
];

export const MERKORA_TARIFF_CATALOG: TariffItem[] = [...historical, ...reconstructed];

export const GDJ_PER_XOF = 4;
export const XOF_PER_GDJ = 0.25;
export const NEW_ACCOUNT_BONUS_GDJ = 2000;
export const REFERRAL_BONUS_GDJ = 1000;
export const SUBSCRIPTION_INVITEE_LIMITS = { essentiel: 3, createur: 5 } as const;
export const SUBSCRIPTION_PLANS = {
  decouverte: {
    priceXof: 0, yearlyPriceXof: 0, monthlyPriceGdj: 0, initialBonusGdj: 2000,
    renewalBonusGdj: 0, activeProjects: 1, users: 1, prototypesPerProject: 1,
    workspaces: 1, invitedActiveLimit: 0, graceDays: 0,
  },
  essentiel: {
    priceXof: 2500, yearlyPriceXof: 25000, monthlyPriceGdj: 10000, initialBonusGdj: 5000,
    renewalBonusGdj: 7500, activeProjects: 3, users: 1, prototypesPerProject: 2,
    workspaces: 1, invitedActiveLimit: 3, graceDays: 15,
  },
  createur: {
    priceXof: 7500, yearlyPriceXof: 75000, monthlyPriceGdj: 30000, initialBonusGdj: 15000,
    renewalBonusGdj: 22500, activeProjects: 6, users: 4, prototypesPerProject: 5,
    workspaces: 3, invitedActiveLimit: 5, graceDays: 15,
  },
  organisation: {
    priceXof: 20000, yearlyPriceXof: 200000, monthlyPriceGdj: 80000, initialBonusGdj: 40000,
    renewalBonusGdj: 60000, activeProjects: 10, users: null, prototypesPerProject: 5,
    workspaces: null, invitedActiveLimit: null, graceDays: 20,
    departments: "extensible", seats: "contractual", multiEntity: true,
    localAdministrators: true, groupGovernance: true, auditLog: true,
    financialCompartmentalization: true, documentLibrary: true,
  },
} as const;

export function xofToGdj(xof: number): number {
  if (!Number.isSafeInteger(xof) || xof < 0) throw new RangeError("Le montant FCFA doit être un entier positif ou nul.");
  return xof * GDJ_PER_XOF;
}

export function gdjToXof(gdj: number): number {
  if (!Number.isSafeInteger(gdj) || gdj < 0) throw new RangeError("Le montant GDJ doit être un entier positif ou nul.");
  return gdj / GDJ_PER_XOF;
}

export function getTariff(code: string): TariffItem | undefined {
  return MERKORA_TARIFF_CATALOG.find((entry) => entry.code === code);
}

export function quoteTariff(code: string, tier: TariffTier) {
  const entry = getTariff(code);
  if (!entry) throw new Error(`Tarif inconnu : ${code}`);
  if (entry.billingAudience !== "client") throw new Error(`Tarif interne non facturable au client : ${code}`);
  const priceXof = entry.tiers[tier].merkoraXof;
  return {
    code: entry.code,
    name: entry.name,
    tier,
    status: entry.status,
    priceXof,
    priceGdj: xofToGdj(priceXof),
  };
}

export function quoteBasket(lines: Array<{ code: string; tier: TariffTier; quantity?: number }>) {
  const items = lines.map((line) => {
    const quantity = line.quantity ?? 1;
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new RangeError("La quantité doit être un entier supérieur à zéro.");
    const quote = quoteTariff(line.code, line.tier);
    return { ...quote, quantity, lineTotalXof: quote.priceXof * quantity, lineTotalGdj: quote.priceGdj * quantity };
  });
  return {
    items,
    totalXof: items.reduce((sum, line) => sum + line.lineTotalXof, 0),
    totalGdj: items.reduce((sum, line) => sum + line.lineTotalGdj, 0),
    debitAllowed: false as const,
    requiresClientAcceptance: true as const,
  };
}
