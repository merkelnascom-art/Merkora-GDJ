export type IntegrationCategory = "development" | "infrastructure" | "ai" | "design" | "video" | "builder";
export type IntegrationAuthMethod = "oauth" | "api_key" | "manual" | "external_link" | "none";
export type IntegrationTransport = "oauth" | "rest_api" | "mcp" | "manual_handoff" | "verified_webhook";

export interface MerKoraIntegration {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  authMethod: IntegrationAuthMethod;
  directions: ("outbound" | "inbound")[];
  transport: IntegrationTransport;
  capabilities: string[];
  initialStatus: "not_configured";
  verificationRequired: boolean;
  connectionNotes: string;
  workspaces: string[];
}

/**
 * Reference catalogue only. A listed tool is not considered connected until
 * credentials, scopes and a live verification have been completed.
 */
export const MERKORA_INTEGRATIONS: readonly MerKoraIntegration[] = [
  { id: "github", name: "GitHub", category: "development", description: "Dépôts, branches, issues, pull requests et preuves de réalisation.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "oauth", capabilities: ["Code source", "Branches", "Pull requests", "CI/CD"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Autoriser uniquement les dépôts et organisations nécessaires. Toute écriture doit rester soumise aux permissions du projet.", workspaces: ["admin", "fabrique"] },
  { id: "vercel", name: "Vercel", category: "infrastructure", description: "Projets web, previews, déploiements et observabilité.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "rest_api", capabilities: ["Projets", "Previews", "Déploiements", "Logs"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Aucun déploiement de production sans autorisation distincte.", workspaces: ["admin", "fabrique"] },
  { id: "supabase", name: "Supabase", category: "infrastructure", description: "Base de données, authentification, stockage, fonctions et politiques.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "rest_api", capabilities: ["PostgreSQL", "Auth", "Storage", "Edge Functions"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Les migrations doivent être additives, testées et approuvées avant toute application en production.", workspaces: ["admin", "fabrique"] },
  { id: "render", name: "Render", category: "infrastructure", description: "Services applicatifs, bases et journaux d'exploitation.", authMethod: "api_key", directions: ["outbound", "inbound"], transport: "rest_api", capabilities: ["Services", "Databases", "Logs", "Deploys"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Vérifier les coûts, quotas et services ciblés avant toute création ou modification.", workspaces: ["admin", "fabrique"] },
  { id: "netlify", name: "Netlify", category: "infrastructure", description: "Hébergement web, sites, previews et fonctions.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "rest_api", capabilities: ["Sites", "Deploys", "Previews", "Functions"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Toute publication réelle doit être explicitement autorisée.", workspaces: ["admin", "fabrique"] },
  { id: "openai", name: "OpenAI", category: "ai", description: "Modèles IA, analyse, génération et orchestration d'outils.", authMethod: "api_key", directions: ["outbound"], transport: "rest_api", capabilities: ["Analyse", "Génération", "Agents", "Outils"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Clé serveur uniquement, limites de dépenses et modèles autorisés à configurer avant activation.", workspaces: ["assistant", "fabrique", "admin"] },
  { id: "gemini", name: "Google Gemini", category: "ai", description: "Modèles multimodaux et analyse complémentaire.", authMethod: "api_key", directions: ["outbound"], transport: "rest_api", capabilities: ["Analyse multimodale", "Raisonnement", "Génération"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Clé serveur et plafond de consommation obligatoires avant utilisation.", workspaces: ["assistant", "fabrique", "admin"] },
  { id: "anthropic", name: "Anthropic Claude", category: "ai", description: "Analyse, rédaction technique et revue de code.", authMethod: "api_key", directions: ["outbound"], transport: "rest_api", capabilities: ["Analyse", "Revue de code", "Rédaction"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Clé serveur et budget fournisseur à valider séparément.", workspaces: ["assistant", "fabrique", "admin"] },
  { id: "figma", name: "Figma", category: "design", description: "Maquettes, composants, bibliothèques et collaboration design.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "mcp", capabilities: ["Maquettes", "Design system", "Commentaires"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Vérifier les fichiers et équipes accessibles avant synchronisation.", workspaces: ["admin", "studio_visuel", "fabrique"] },
  { id: "notion", name: "Notion", category: "builder", description: "Documentation, connaissances, tâches et suivi de projet.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "mcp", capabilities: ["Pages", "Bases", "Documentation", "Tâches"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Limiter l'accès aux espaces de travail et pages explicitement partagés.", workspaces: ["client", "admin", "assistant", "fabrique"] },
  { id: "opera", name: "Opera Browser", category: "builder", description: "Navigation web assistée et vérification visuelle des parcours.", authMethod: "manual", directions: ["outbound", "inbound"], transport: "manual_handoff", capabilities: ["Navigation", "Inspection", "Captures"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "L'accès au navigateur reste limité aux sessions et permissions accordées.", workspaces: ["admin", "assistant", "fabrique"] },
  { id: "descript", name: "Descript", category: "video", description: "Montage, transcription, clips et production audiovisuelle.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "rest_api", capabilities: ["Montage", "Transcription", "Clips", "Audio"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Vérifier les droits médias et les coûts de traitement avant lancement.", workspaces: ["creation_media", "admin"] },
  { id: "magicpath", name: "MagicPath", category: "builder", description: "Prototypage d'interfaces et conception de produits numériques.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "mcp", capabilities: ["Prototypes", "Interfaces", "Parcours"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Toute synchronisation doit conserver la version validée du dossier client.", workspaces: ["client", "admin", "fabrique"] },
  { id: "tldraw", name: "tldraw", category: "design", description: "Schémas, diagrammes et ateliers de conception.", authMethod: "oauth", directions: ["outbound", "inbound"], transport: "mcp", capabilities: ["Diagrammes", "Wireframes", "Ateliers"], initialStatus: "not_configured", verificationRequired: true, connectionNotes: "Les tableaux restent liés au projet et aux permissions de ses membres.", workspaces: ["client", "admin", "studio_visuel"] },
];
