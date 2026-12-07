"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getIntegrationStatusPresentation } from "@/lib/integrations/presentation";

type Integration = {
  id: string;
  name: string;
  category: string;
  description: string;
  authMethod: string;
  directions: ("outbound" | "inbound")[];
  transport: string;
  capabilities: string[];
  initialStatus: "not_configured";
  verificationRequired: boolean;
  connectionNotes: string;
  workspaces?: string[];
};

const categoryLabels: Record<string, string> = {
  development: "Développement",
  infrastructure: "Infrastructure",
  ai: "Intelligence artificielle",
  design: "Design",
  video: "Vidéo & création",
  builder: "Constructeurs",
};

const authLabels: Record<string, string> = {
  oauth: "Autorisation sécurisée (OAuth)",
  api_key: "Clé API (à configurer)",
  github_app: "Application GitHub MerKora (installation)",
  manual: "Utilisation manuelle",
  external_link: "Lien externe",
  none: "Aucune authentification",
};

const directionLabels: Record<string, string> = {
  outbound: "MerKora → outil",
  inbound: "Outil → MerKora",
};

const workspaceLabels: Record<string, string> = {
  client: "Espace client",
  admin: "Administration",
  assistant: "Copilote IA",
  studio_visuel: "Studio visuel",
  fabrique: "Fabrique de projets",
  creation_media: "Création média",
};

const transportLabels: Record<string, string> = {
  oauth: "OAuth",
  github_app: "GitHub App API",
  rest_api: "API REST",
  mcp: "MCP",
  manual_handoff: "Passage manuel",
  verified_webhook: "Webhook vérifié",
};

export default function AdminIntegrationsPage() {
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedWorkspace, setSelectedWorkspace] = useState("all");
  const [factoryAiEnabled, setFactoryAiEnabled] = useState(false);
  const [factoryAiControlReady, setFactoryAiControlReady] = useState(false);
  const [factoryAiReason, setFactoryAiReason] = useState("Contrôle IA non installé.");
  const [aiChangeReason, setAiChangeReason] = useState("");
  const [aiSaving, setAiSaving] = useState(false);
  const [aiMessage, setAiMessage] = useState("");
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [expandedIntegrationId, setExpandedIntegrationId] = useState<string | null>(null);
  const [diagnosticError, setDiagnosticError] = useState("");
  const [githubLoading, setGithubLoading] = useState(false);
  const [githubDiagnostic, setGithubDiagnostic] = useState<{
    verified: boolean;
    message: string;
    read?: boolean;
    write?: boolean;
    workflow?: boolean;
    cleanup?: string;
    reason?: string;
    cleanupBranch?: string;
  } | null>(null);
  const [diagnosticResults, setDiagnosticResults] = useState<Array<{
    provider: "openai" | "gemini" | "vercel_ai_gateway";
    status: string;
    model: string;
    httpStatus?: number;
    latencyMs?: number;
    errorType?: string;
    providerMessage?: string;
    modelsAvailable?: number;
  }> | null>(null);

  async function runAiDiagnostics() {
    setDiagnosticLoading(true);
    setDiagnosticError("");
    setDiagnosticResults(null);
    try {
      const response = await fetch("/api/admin/ai-diagnostics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        cache: "no-store",
      });
      const payload = await response.json() as {
        error?: string;
        results?: Array<{
          provider: "openai" | "gemini" | "vercel_ai_gateway";
          status: string;
          model: string;
          httpStatus?: number;
          latencyMs?: number;
          errorType?: string;
    providerMessage?: string;
    modelsAvailable?: number;
        }>;
      };
      if (!response.ok) throw new Error(payload.error || "Le contrôle des fournisseurs IA a échoué.");
      setDiagnosticResults(Array.isArray(payload.results) ? payload.results : []);
    } catch (cause) {
      setDiagnosticError(cause instanceof Error ? cause.message : "Impossible de joindre le contrôle IA.");
    } finally {
      setDiagnosticLoading(false);
    }
  }

  async function runGitHubConnectionCheck() {
    setGithubLoading(true);
    setGithubDiagnostic(null);
    setError("");
    try {
      const response = await fetch("/api/admin/integrations/github/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        cache: "no-store",
      });
      const payload = await response.json() as {
        verified?: boolean;
        read?: boolean;
        write?: boolean;
        workflow?: boolean;
        cleanup?: string;
        message?: string;
        reason?: string;
        cleanupBranch?: string;
      };
      setGithubDiagnostic({
        verified: response.ok && payload.verified === true,
        message: payload.message || "Le contrôle GitHub n'a pas abouti.",
        read: payload.read,
        write: payload.write,
        workflow: payload.workflow,
        cleanup: payload.cleanup,
        reason: payload.reason,
        cleanupBranch: payload.cleanupBranch,
      });
    } catch (cause) {
      setGithubDiagnostic({
        verified: false,
        message: cause instanceof Error ? cause.message : "Impossible de joindre le contrôle GitHub.",
      });
    } finally {
      setGithubLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/integrations", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as { integrations?: Integration[]; error?: string; factoryAiEnabled?: boolean; factoryAiControlReady?: boolean; factoryAiReason?: string };
        if (!response.ok) throw new Error(payload.error || "Accès refusé.");
        if (active) {
          setIntegrations(Array.isArray(payload.integrations) ? payload.integrations : []);
          setFactoryAiEnabled(payload.factoryAiEnabled === true);
          setFactoryAiControlReady(payload.factoryAiControlReady === true);
          setFactoryAiReason(typeof payload.factoryAiReason === "string" ? payload.factoryAiReason : "");
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les intégrations.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function changeFactoryAiState() {
    setAiSaving(true);
    setAiMessage("");
    setError("");
    try {
      const response = await fetch("/api/admin/integrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !factoryAiEnabled, reason: aiChangeReason.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "Modification du contrôle IA impossible.");
      setFactoryAiEnabled(payload.factoryAiEnabled === true);
      setFactoryAiReason(typeof payload.factoryAiReason === "string" ? payload.factoryAiReason : aiChangeReason.trim());
      setAiChangeReason("");
      setAiMessage(payload.message ?? "Contrôle IA mis à jour.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Le contrôle IA n'a pas pu être modifié.");
    } finally {
      setAiSaving(false);
    }
  }

  const workspaceFiltered = useMemo(() => selectedWorkspace === "all"
    ? integrations
    : integrations.filter((item) => item.workspaces?.includes(selectedWorkspace)), [integrations, selectedWorkspace]);

  const grouped = useMemo(() => workspaceFiltered.reduce<Record<string, Integration[]>>((groups, item) => {
    (groups[item.category] ??= []).push(item);
    return groups;
  }, {}), [workspaceFiltered]);

  return (
    <main style={{ minHeight: "100vh", background: "#f6f7fb", color: "#172033", padding: "clamp(20px, 4vw, 48px)", fontFamily: "Arial, sans-serif" }}>
      <div style={{ maxWidth: 1120, margin: "0 auto" }}>
        <Link href="/admin" style={{ color: "#5d55bd", textDecoration: "none", fontWeight: 700 }}>← Retour à l’administration</Link>
        <header style={{ margin: "28px 0 24px" }}>
          <p style={{ color: "#6d65c8", fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>CENTRE DE CONTRÔLE · ADMINISTRATION</p>
          <h1 style={{ fontSize: "clamp(30px, 5vw, 44px)", margin: "8px 0" }}>Écosystème d’intégrations</h1>
          <p style={{ color: "#667085", maxWidth: 720, lineHeight: 1.6 }}>Les outils que MerKora pourra coordonner. Une présence dans ce catalogue ne signifie pas qu’un compte est connecté ou qu’une dépense est autorisée.</p>
        </header>

        <section aria-labelledby="ai-provider-check-title" style={{ background: "#fff", border: "1px solid #dfe3ed", borderRadius: 18, padding: 20, marginBottom: 20 }}>
          <p style={{ color: "#6d65c8", fontSize: 10, fontWeight: 850, letterSpacing: 1.5, margin: "0 0 6px" }}>TEST DE CONNECTIVITÉ · APPELS RÉELS</p>
          <h2 id="ai-provider-check-title" style={{ fontSize: 20, margin: "0 0 8px" }}>Vérifier OpenAI et Gemini</h2>
          <p style={{ color: "#667085", fontSize: 12, lineHeight: 1.65, maxWidth: 760 }}>
            Lance une requête minimale vers chaque fournisseur avec les clés conservées côté serveur. Aucun secret n’est affiché. Ce test ne lance pas la Fabrique et ne modifie aucun dossier.
          </p>
          <button type="button" onClick={runAiDiagnostics} disabled={diagnosticLoading}
            style={{ border: 0, borderRadius: 10, padding: "12px 18px", background: diagnosticLoading ? "#eceef3" : "#29245f", color: diagnosticLoading ? "#737b8a" : "#fff", fontWeight: 800, cursor: diagnosticLoading ? "wait" : "pointer" }}>
            {diagnosticLoading ? "Appels aux fournisseurs en cours…" : "Tester les deux clés IA"}
          </button>
          {diagnosticError && <p role="alert" style={{ color: "#9b2922", fontSize: 12, marginBottom: 0 }}>{diagnosticError}</p>}
          {diagnosticResults && (
            <div aria-live="polite" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 16 }}>
              {diagnosticResults.map((result) => {
                const valid = result.status === "valid";
                const label = valid ? "Clé valide · réponse reçue"
                  : result.status === "invalid_key" ? "Clé refusée"
                  : result.status === "permission_denied" ? "Droits ou restrictions API"
                  : result.status === "not_configured" ? "Clé absente sur cette branche"
                  : result.status === "quota_or_rate_limit" ? "Quota ou limite de requêtes"
                  : result.status === "network_error" ? "Erreur de connexion"
                  : "Erreur fournisseur ou modèle";
                return (
                  <article key={result.provider} style={{ border: "1px solid #e5e7ef", borderRadius: 12, padding: 14 }}>
                    <strong style={{ display: "block", fontSize: 14 }}>{result.provider === "openai" ? "OpenAI" : result.provider === "gemini" ? "Google Gemini" : "Vercel AI Gateway"}</strong>
                    <p style={{ margin: "8px 0 4px", fontSize: 12, fontWeight: 800, color: valid ? "#176b3a" : "#8a5a00" }}>{label}</p>
                    <p style={{ margin: 0, color: "#667085", fontSize: 11 }}>Modèle : {result.model}</p>
                    {typeof result.httpStatus === "number" && <p style={{ margin: "4px 0 0", color: "#667085", fontSize: 11 }}>HTTP {result.httpStatus}</p>}
                    {typeof result.latencyMs === "number" && <p style={{ margin: "4px 0 0", color: "#667085", fontSize: 11 }}>Temps : {result.latencyMs} ms</p>}
                    {typeof result.modelsAvailable === "number" && <p style={{ margin: "4px 0 0", color: "#667085", fontSize: 11 }}>Modèles disponibles : {result.modelsAvailable}</p>}
                    {result.errorType && <p style={{ margin: "4px 0 0", color: "#667085", fontSize: 11 }}>Détail : {result.errorType}</p>}
                    {result.providerMessage && <p style={{ margin: "6px 0 0", color: "#8a3b32", fontSize: 11, lineHeight: 1.45 }}>{result.providerMessage}</p>}
                  </article>
                );
              })}
            </div>
          )}
          <p style={{ color: "#7b8292", fontSize: 10, margin: "12px 0 0" }}>Le test effectue une très petite génération facturable selon les tarifs des fournisseurs. Il est réservé aux administrateurs.</p>
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(260px,.6fr)", gap: 18, alignItems: "center", background: "#fff", border: "1px solid #e2e4ef", borderRadius: 18, padding: 20, marginBottom: 20 }}>
          <div>
            <p style={{ color: "#6d65c8", fontSize: 10, fontWeight: 850, letterSpacing: 1.5, margin: "0 0 6px" }}>COMMANDE ADMINISTRATEUR</p>
            <h2 style={{ fontSize: 20, margin: "0 0 8px" }}>Contrôle « IA active » · Fabrique MerKora</h2>
            <p style={{ color: "#667085", fontSize: 12, lineHeight: 1.65, margin: 0 }}>
              {factoryAiEnabled
                ? "L’orchestration IA est autorisée pour les dossiers qui remplissent aussi les conditions de paiement, de lancement et de budget."
                : "L’orchestration IA reste désactivée. Aucun dossier ne peut être envoyé automatiquement à la Fabrique."}
              {" "}Ce bouton n’engage aucune dépense et ne lance aucune tâche à lui seul.
            </p>
            <p style={{ color: "#7b8292", fontSize: 11, margin: "8px 0 0" }}>Dernier motif enregistré : {factoryAiReason || "Aucun motif."}</p>
          </div>
          <div style={{ display: "grid", gap: 9 }}>
            <strong style={{ color: factoryAiEnabled ? "#176b3a" : "#8a5a00", fontSize: 13 }}>
              IA {factoryAiEnabled ? "ACTIVE" : "DÉSACTIVÉE"}
            </strong>
            <textarea value={aiChangeReason} onChange={(event) => setAiChangeReason(event.target.value)} rows={2} maxLength={500}
              placeholder="Motif obligatoire (8 à 500 caractères)"
              style={{ width: "100%", boxSizing: "border-box", border: "1px solid #dfe2eb", borderRadius: 9, padding: 10, font: "inherit", fontSize: 11, resize: "vertical" }} />
            <button type="button" onClick={changeFactoryAiState}
              disabled={!factoryAiControlReady || aiSaving || aiChangeReason.trim().length < 8}
              style={{ border: 0, borderRadius: 9, padding: 11, background: !factoryAiControlReady || aiSaving || aiChangeReason.trim().length < 8 ? "#eceef3" : factoryAiEnabled ? "#9b3c36" : "#176b58", color: !factoryAiControlReady || aiSaving || aiChangeReason.trim().length < 8 ? "#737b8a" : "#fff", fontWeight: 800, cursor: !factoryAiControlReady || aiSaving || aiChangeReason.trim().length < 8 ? "not-allowed" : "pointer" }}>
              {aiSaving ? "Enregistrement…" : factoryAiEnabled ? "Désactiver l’IA" : "Activer l’IA"}
            </button>
            {!factoryAiControlReady && <small style={{ color: "#8a5a00", lineHeight: 1.5 }}>Le contrôle sécurisé attend l’application de la migration runtime sur l’environnement de test. L’IA reste bloquée par défaut.</small>}
            {aiMessage && <p role="status" style={{ margin: 0, color: "#176b58", fontSize: 11 }}>{aiMessage}</p>}
          </div>
        </section>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 28 }}>
          <Summary label="Outils référencés" value={integrations.length} />
          <Summary label="Connexions IA vérifiées" value={diagnosticResults?.filter((item) => item.status === "valid").length ?? 0} />
          <Summary label="Flux bidirectionnels prévus" value={integrations.filter((item) => item.directions.includes("inbound") && item.directions.includes("outbound")).length} />
          <Summary label="Vérifications nécessaires" value={integrations.filter((item) => item.verificationRequired).length} />
        </section>

        {!loading && !error && (
          <section style={{ marginBottom: 22 }}>
            <h2 style={{ fontSize: 17, margin: "0 0 10px" }}>Connexions par espace</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {[{ id: "all", label: "Tous les espaces" }, ...Object.entries(workspaceLabels).map(([id, label]) => ({ id, label }))].map((workspace) => {
                const count = workspace.id === "all" ? integrations.length : integrations.filter((item) => item.workspaces?.includes(workspace.id)).length;
                const active = selectedWorkspace === workspace.id;
                return (
                  <button key={workspace.id} type="button" onClick={() => setSelectedWorkspace(workspace.id)}
                    aria-pressed={active}
                    style={{ border: active ? "1px solid #5d55c7" : "1px solid #dfe2eb", borderRadius: 999, padding: "9px 13px", background: active ? "#f0efff" : "#fff", color: active ? "#4d46a8" : "#475467", fontWeight: 700, cursor: "pointer" }}>
                    {workspace.label} · {count}
                  </button>
                );
              })}
            </div>
            <p style={{ color: "#667085", fontSize: 12, margin: "10px 0 0" }}>Sélectionnez un espace pour voir uniquement les outils qui lui sont attribués. Les connexions restent à configurer individuellement.</p>
          </section>
        )}

        {loading && <p role="status">Chargement du catalogue sécurisé…</p>}
        {error && <div role="alert" style={{ background: "#fff1f0", color: "#9b2922", padding: 18, borderRadius: 14 }}>{error} <p>Connectez-vous avec un compte administrateur autorisé, puis rechargez cette page.</p></div>}

        {!loading && !error && Object.entries(grouped).map(([category, items]) => (
          <section key={category} style={{ marginBottom: 30 }}>
            <h2 style={{ fontSize: 19, marginBottom: 12 }}>{categoryLabels[category] ?? category}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 310px), 1fr))", gap: 14 }}>
              {items.map((item) => {
                const diagnosticProvider = item.id === "vercel_ai_gateway" ? "vercel_ai_gateway" : item.id === "openai" || item.id === "gemini" ? item.id : null;
                const diagnostic = diagnosticProvider ? diagnosticResults?.find((result) => result.provider === diagnosticProvider) : undefined;
                const status = getIntegrationStatusPresentation(
                  item.id === "github"
                    ? githubDiagnostic?.verified ? "connected" : githubDiagnostic ? "error" : item.initialStatus
                    : diagnostic?.status === "valid" ? "connected" : diagnostic ? "error" : item.initialStatus,
                );
                return (
                  <article key={item.id} style={{ background: "#fff", border: "1px solid #e6e8ef", borderRadius: 18, padding: 20, boxShadow: "0 5px 18px rgba(25, 30, 60, .04)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
                      <h3 style={{ fontSize: 18, margin: 0 }}>{item.name}</h3>
                      <span style={{ fontSize: 11, borderRadius: 99, padding: "6px 9px", background: status.tone === "success" ? "#e9f8ef" : status.tone === "warning" ? "#fff5df" : "#eef0f4", color: status.tone === "success" ? "#176b3a" : status.tone === "warning" ? "#8a5a00" : "#596273", whiteSpace: "nowrap" }}>{status.label}</span>
                    </div>
                    <p style={{ color: "#667085", lineHeight: 1.5, minHeight: 46 }}>{item.description}</p>
                    <p style={{ fontSize: 12, color: "#475467" }}><strong>Autorisation :</strong> {authLabels[item.authMethod] ?? item.authMethod}</p>
                    <p style={{ fontSize: 12, color: "#475467" }}><strong>Transport :</strong> {transportLabels[item.transport] ?? item.transport}</p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "10px 0" }}>
                      {item.directions.map((direction) => <span key={direction} style={{ fontSize: 10, color: "#175c49", background: "#e8f5f0", padding: "5px 7px", borderRadius: 6 }}>{directionLabels[direction]}</span>)}
                    </div>
                    {item.verificationRequired && <p style={{ fontSize: 12, color: "#8a5a00", background: "#fff8e8", padding: 9, borderRadius: 9 }}>Vérification préalable requise</p>}
                    <p style={{ fontSize: 13, lineHeight: 1.5 }}>{item.connectionNotes}</p>
                    <p style={{ fontSize: 11, color: "#667085", margin: "12px 0 6px", fontWeight: 700 }}>ESPACES MERKORA CONCERNÉS</p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {(item.workspaces ?? []).map((workspace) => <span key={workspace} style={{ fontSize: 10, color: "#175c49", background: "#e8f5f0", padding: "5px 7px", borderRadius: 6 }}>{workspaceLabels[workspace] ?? workspace}</span>)}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                      {item.capabilities.map((capability) => <span key={capability} style={{ fontSize: 10, color: "#5550a8", background: "#f0efff", padding: "5px 7px", borderRadius: 6 }}>{capability}</span>)}
                    </div>
                    <button type="button"
                      onClick={() => {
                        if (item.id === "github") {
                          void runGitHubConnectionCheck();
                          return;
                        }
                        if (item.id === "openai" || item.id === "gemini" || item.id === "vercel_ai_gateway") {
                          void runAiDiagnostics();
                          return;
                        }
                        setExpandedIntegrationId((current) => current === item.id ? null : item.id);
                      }}
                      style={{ marginTop: 18, width: "100%", border: 0, borderRadius: 10, padding: 11, background: "#29245f", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                      {item.id === "github" ? githubLoading ? "Vérification GitHub…" : "Tester lecture et écriture" : item.id === "openai" || item.id === "gemini" || item.id === "vercel_ai_gateway" ? "Tester la connexion" : expandedIntegrationId === item.id ? "Fermer le guide" : "Préparer la connexion"}
                    </button>
                    {item.id === "github" && githubDiagnostic && (
                      <div role="status" aria-live="polite" style={{ marginTop: 12, padding: 13, borderRadius: 10, background: githubDiagnostic.verified ? "#edf8f0" : "#fff5e8", border: "1px solid #e4e5ef" }}>
                        <strong style={{ fontSize: 12, color: githubDiagnostic.verified ? "#176b3a" : "#8a5a00" }}>
                          {githubDiagnostic.verified ? "Accès GitHub confirmé" : "Vérification GitHub non concluante"}
                        </strong>
                        <p style={{ margin: "6px 0", fontSize: 11, lineHeight: 1.5, color: "#475467" }}>{githubDiagnostic.message}</p>
                        {githubDiagnostic.verified && <p style={{ margin: 0, fontSize: 11, color: "#176b3a" }}>Lecture : confirmée · Écriture : confirmée · Workflow Actions : confirmé · Branche de contrôle : supprimée</p>}
                        {githubDiagnostic.cleanupBranch && <p style={{ margin: 0, fontSize: 11, color: "#9b2922" }}>Branche temporaire à nettoyer : {githubDiagnostic.cleanupBranch}</p>}
                      </div>
                    )}
                    {expandedIntegrationId === item.id && (
                      <div style={{ marginTop: 12, padding: 13, borderRadius: 10, background: "#f7f7fb", border: "1px solid #e4e5ef" }}>
                        <strong style={{ fontSize: 12 }}>Parcours de connexion · {item.name}</strong>
                        {item.authMethod === "api_key" ? (
                          <p style={{ fontSize: 11, lineHeight: 1.55, color: "#475467" }}>La clé doit être ajoutée dans Vercel → Projet MerKora GDJ → Settings → Environment Variables, sur Preview et sur cette branche. Ne colle jamais une clé dans cette page ni dans le chat. Après configuration, utilise le bouton de test fournisseur.</p>
                        ) : item.authMethod === "oauth" ? (
                          <p style={{ fontSize: 11, lineHeight: 1.55, color: "#475467" }}>L'autorisation OAuth de {item.name} n'est pas encore implémentée dans cette version. Il faut enregistrer l'application OAuth du fournisseur, définir son identifiant et son secret côté serveur, puis créer et tester le rappel OAuth avant de déclarer la connexion active.</p>
                        ) : (
                          <p style={{ fontSize: 11, lineHeight: 1.55, color: "#475467" }}>Cette intégration nécessite une procédure manuelle et une validation des permissions avant toute utilisation. Aucun accès n'est déclaré actif automatiquement.</p>
                        )}
                        <p style={{ margin: "6px 0 0", fontSize: 10, color: "#7b8292" }}>État honnête : aucun accès n'est considéré comme connecté sans authentification et test dédiés.</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
        <p style={{ color: "#778092", fontSize: 12, marginTop: 36 }}>Sécurité : aucune clé API n’est affichée ici. Les connexions, autorisations et budgets seront ajoutés séparément après validation.</p>
      </div>
    </main>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return <article style={{ background: "#fff", border: "1px solid #e6e8ef", borderRadius: 14, padding: 18 }}>
    <p style={{ color: "#667085", fontSize: 12, margin: 0 }}>{label}</p>
    <strong style={{ display: "block", fontSize: 28, marginTop: 7 }}>{value}</strong>
  </article>;
}

export { AdminIntegrationsPage as AdminIntegrationsPanel };
