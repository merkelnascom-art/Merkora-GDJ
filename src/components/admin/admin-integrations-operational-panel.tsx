"use client";

import { useEffect, useState } from "react";
import { MERKORA_INTEGRATIONS } from "@/lib/integrations/catalog";

type ProviderResult = {
  provider: "openai" | "gemini" | "ai-gateway";
  status: string;
  model: string;
  httpStatus?: number;
  latencyMs?: number;
  errorType?: string;
  availableModels?: number;
};

const labels: Record<string, string> = {
  development: "Développement",
  infrastructure: "Infrastructure",
  ai: "Intelligence artificielle",
  design: "Design",
  video: "Vidéo & création",
  builder: "Constructeurs",
};
const auth: Record<string, string> = {
  oauth: "OAuth sécurisé",
  api_key: "Clé API serveur",
  manual: "Passage manuel",
  external_link: "Lien externe",
  none: "Aucune authentification",
};
const transport: Record<string, string> = {
  oauth: "OAuth",
  rest_api: "API REST",
  mcp: "MCP",
  manual_handoff: "Passage manuel",
  verified_webhook: "Webhook vérifié",
};
const prerequisites: Record<string, string[]> = {
  github: ["Autoriser l'application GitHub sur le dépôt MerKora GDJ uniquement.", "Limiter les permissions aux dépôts, branches et demandes nécessaires.", "Tester la lecture avant d'autoriser toute écriture."],
  vercel: ["Autoriser le projet Vercel MerKora GDJ.", "Limiter l'accès aux projets et environnements nécessaires.", "Tester la lecture des déploiements avant toute action de publication."],
  supabase: ["Sélectionner le projet Supabase de test.", "Utiliser une clé serveur conservée exclusivement côté serveur.", "Vérifier les permissions et migrations sans modifier les données existantes."],
  render: ["Fournir un jeton API Render côté serveur.", "Limiter les services accessibles.", "Vérifier les quotas et coûts avant toute modification."],
  netlify: ["Autoriser le site Netlify concerné.", "Limiter les permissions aux sites nécessaires.", "Interdire les publications sans confirmation explicite."],
  "ai-gateway": ["Configurer AI_GATEWAY_API_KEY ou utiliser VERCEL_OIDC_TOKEN sur un déploiement Vercel.", "Tester l’authentification de la passerelle et vérifier les modèles accessibles.", "Définir des budgets et les modèles autorisés."],
  openai: ["Configurer OPENAI_API_KEY ou le fournisseur IA central retenu dans l'environnement Vercel.", "Lancer le test réel du fournisseur depuis ce centre.", "Définir un modèle autorisé et un plafond de consommation."],
  gemini: ["Configurer GEMINI_API_KEY dans l'environnement Vercel.", "Lancer le test réel du fournisseur depuis ce centre.", "Définir les modèles autorisés et un plafond de consommation."],
  anthropic: ["Configurer la clé Anthropic côté serveur.", "Définir les modèles autorisés.", "Tester l'accès et fixer un budget fournisseur."],
  figma: ["Autoriser l'espace de travail Figma concerné.", "Limiter l'accès aux fichiers du projet.", "Vérifier la lecture avant toute synchronisation."],
  notion: ["Autoriser explicitement les pages et bases Notion nécessaires.", "Limiter l'intégration à l'espace de travail concerné.", "Tester la lecture avant toute création ou modification."],
  opera: ["Activer le connecteur de navigateur autorisé.", "Limiter les sessions et domaines accessibles.", "Demander une validation avant toute action sensible."],
  descript: ["Autoriser l'espace Descript concerné.", "Vérifier les droits sur les médias.", "Contrôler les coûts avant traitement."],
  magicpath: ["Autoriser le projet MagicPath concerné.", "Associer les prototypes au dossier MerKora validé.", "Tester une synchronisation sans écraser de version."],
  tldraw: ["Autoriser l'espace de travail tldraw.", "Associer les tableaux au projet concerné.", "Vérifier les permissions des membres."],
};

function resultLabel(status?: string) {
  if (status === "valid") return "Authentification vérifiée";
  if (status === "invalid_key") return "Clé refusée";
  if (status === "permission_denied") return "Permission ou accès refusé";
  if (status === "quota_or_rate_limit") return "Quota ou limite atteinte";
  if (status === "not_configured") return "Clé absente dans cet environnement";
  if (status === "network_error") return "Erreur de connexion";
  if (status) return "Échec du test fournisseur";
  return "Non testé";
}

export default function AdminIntegrationsOperationalPanel() {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ProviderResult[] | null>(null);
  const [error, setError] = useState("");
  const [factoryEnabled, setFactoryEnabled] = useState(false);
  const [factoryReady, setFactoryReady] = useState(false);
  const [factoryReason, setFactoryReason] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  async function loadControl() {
    try {
      const response = await fetch("/api/admin/integrations", { cache: "no-store" });
      const payload = await response.json();
      if (response.ok) {
        setFactoryEnabled(payload.factoryAiEnabled === true);
        setFactoryReady(payload.factoryAiControlReady === true);
        setFactoryReason(typeof payload.factoryAiReason === "string" ? payload.factoryAiReason : "");
      }
    } catch { /* The control remains disabled until the server confirms its state. */ }
  }

  async function testProviders() {
    setLoading(true); setError(""); setResults(null);
    try {
      const response = await fetch("/api/admin/ai-diagnostics", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Le diagnostic IA a échoué.");
      setResults(Array.isArray(payload.results) ? payload.results : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de joindre le diagnostic IA.");
    } finally { setLoading(false); }
  }

  async function changeFactory() {
    setSaving(true); setNotice(""); setError("");
    try {
      const response = await fetch("/api/admin/integrations", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !factoryEnabled, reason: reason.trim() }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Modification impossible.");
      setFactoryEnabled(payload.factoryAiEnabled === true);
      setFactoryReason(payload.factoryAiReason || reason.trim());
      setReason("");
      setNotice(payload.message || "Contrôle IA mis à jour.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Modification impossible."); }
    finally { setSaving(false); }
  }

  // Fetch the authoritative factory switch once; absence or error means disabled.
  useEffect(() => { void loadControl(); }, []);

  const groups = MERKORA_INTEGRATIONS.reduce<Record<string, (typeof MERKORA_INTEGRATIONS)[number][]>>((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});
  const validProviders = results?.filter((item) => item.status === "valid").length ?? 0;

  return <main style={{ minHeight: "100vh", background: "#f5f6fa", color: "#172033", padding: "clamp(18px, 4vw, 42px)", fontFamily: "Arial, sans-serif" }}>
    <div style={{ maxWidth: 1160, margin: "0 auto" }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ color: "#6b62c8", fontSize: 11, fontWeight: 800, letterSpacing: 1.8 }}>CENTRE DE CONTRÔLE · ADMINISTRATION</p>
        <h1 style={{ fontSize: "clamp(29px, 5vw, 43px)", margin: "8px 0" }}>Écosystème d’intégrations</h1>
        <p style={{ color: "#667085", maxWidth: 760, lineHeight: 1.65 }}>Un centre de pilotage transparent : état vérifié, prérequis, permissions et tests réels. Une fiche présente dans le catalogue ne signifie jamais qu’un compte est déjà connecté.</p>
      </header>

      <section style={{ background: "#fff", border: "1px solid #e3e6ef", borderRadius: 18, padding: 20, marginBottom: 16 }}>
        <p style={{ color: "#6b62c8", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>DIAGNOSTIC FOURNISSEURS · APPELS RÉELS</p>
        <h2 style={{ fontSize: 21, margin: "6px 0" }}>OpenAI, Google Gemini et Vercel AI Gateway</h2>
        <p style={{ color: "#667085", fontSize: 13, lineHeight: 1.6 }}>Le contrôle vérifie les accès depuis le serveur. OpenAI et Gemini effectuent une génération minimale (coût minime possible) ; AI Gateway vérifie son authentification sans générer de contenu. Les clés ne sont jamais renvoyées au navigateur.</p>
        <button onClick={testProviders} disabled={loading} style={{ border: 0, borderRadius: 10, padding: "12px 18px", background: "#29245f", color: "#fff", fontWeight: 800, opacity: loading ? .6 : 1 }}>{loading ? "Vérification en cours…" : "Tester les clés IA"}</button>
        {error && <p role="alert" style={{ color: "#a12c2c", fontSize: 12 }}>{error}</p>}
        {results && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10, marginTop: 14 }}>
          {results.map((item) => <article key={item.provider} style={{ border: "1px solid #e5e7ef", borderRadius: 12, padding: 14 }}>
            <strong>{item.provider === "openai" ? "OpenAI" : item.provider === "gemini" ? "Google Gemini" : "Vercel AI Gateway"}</strong>
            <p style={{ color: item.status === "valid" ? "#187044" : "#936000", fontWeight: 800, fontSize: 12 }}>{resultLabel(item.status)}</p>
            <small style={{ color: "#667085" }}>Modèle : {item.model}{item.availableModels ? ` · ${item.availableModels} modèles` : ""}{item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}{item.latencyMs ? ` · ${item.latencyMs} ms` : ""}</small>
          </article>)}
        </div>}
      </section>

      <section style={{ background: "#fff", border: "1px solid #e3e6ef", borderRadius: 18, padding: 20, marginBottom: 22, display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(240px,.55fr)", gap: 18 }}>
        <div><p style={{ color: "#6b62c8", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>COMMANDE ADMINISTRATEUR</p>
          <h2 style={{ fontSize: 20, margin: "6px 0" }}>IA de la Fabrique MerKora</h2>
          <p style={{ color: "#667085", fontSize: 13, lineHeight: 1.6 }}>{factoryEnabled ? "Autorisation globale activée. Les contrôles de paiement, budget et validation restent obligatoires." : "Désactivée par défaut. Aucun lancement automatique ne doit être déclenché."}</p>
          <small style={{ color: "#667085" }}>Dernier motif : {factoryReason || "Aucun motif disponible."}</small>
        </div>
        <div style={{ display: "grid", gap: 8, alignContent: "center" }}>
          <strong style={{ color: factoryEnabled ? "#187044" : "#936000" }}>IA {factoryEnabled ? "ACTIVE" : "DÉSACTIVÉE"}</strong>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} placeholder="Motif obligatoire (8 à 500 caractères)" style={{ border: "1px solid #dfe2eb", borderRadius: 9, padding: 10, font: "inherit" }} />
          <button onClick={changeFactory} disabled={!factoryReady || saving || reason.trim().length < 8} style={{ border: 0, borderRadius: 9, padding: 11, background: factoryEnabled ? "#963b35" : "#176b58", color: "#fff", fontWeight: 800, opacity: !factoryReady || saving || reason.trim().length < 8 ? .45 : 1 }}>{saving ? "Enregistrement…" : factoryEnabled ? "Désactiver l’IA" : "Activer l’IA"}</button>
          {!factoryReady && <small style={{ color: "#936000" }}>Contrôle runtime indisponible : activation bloquée par sécurité.</small>}
          {notice && <small role="status" style={{ color: "#187044" }}>{notice}</small>}
        </div>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, marginBottom: 24 }}>
        <Stat label="Outils référencés" value={MERKORA_INTEGRATIONS.length} />
        <Stat label="Contrôles IA réussis" value={validProviders} />
        <Stat label="Tests IA disponibles" value={3} />
        <Stat label="Intégrations avec prérequis" value={MERKORA_INTEGRATIONS.length} />
      </section>

      {Object.entries(groups).map(([category, items]) => <section key={category} style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 19, marginBottom: 12 }}>{labels[category] || category}</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: 13 }}>
          {items.map((item) => {
            const open = expanded === item.id;
            const provider = results?.find((result) => result.provider === (item.id === "ai-gateway" ? "ai-gateway" : item.id));
            return <article key={item.id} style={{ background: "#fff", border: "1px solid #e4e7ef", borderRadius: 16, padding: 17, boxShadow: "0 4px 15px rgba(20,25,50,.035)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                <h3 style={{ fontSize: 17, margin: 0 }}>{item.name}</h3>
                <span style={{ background: provider?.status === "valid" ? "#e7f6ed" : "#f0f1f4", color: provider?.status === "valid" ? "#187044" : "#596273", borderRadius: 99, padding: "5px 8px", fontSize: 10, whiteSpace: "nowrap" }}>{provider ? resultLabel(provider.status) : "Non connecté / non vérifié"}</span>
              </div>
              <p style={{ color: "#667085", lineHeight: 1.55, minHeight: 42, fontSize: 13 }}>{item.description}</p>
              <p style={{ fontSize: 11, color: "#475467" }}><b>Autorisation :</b> {auth[item.authMethod] || item.authMethod}</p>
              <p style={{ fontSize: 11, color: "#475467" }}><b>Transport :</b> {transport[item.transport] || item.transport}</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, margin: "10px 0" }}>{item.capabilities.map((cap) => <span key={cap} style={{ background: "#f0efff", color: "#514aa4", borderRadius: 6, padding: "5px 7px", fontSize: 10 }}>{cap}</span>)}</div>
              <p style={{ color: "#667085", fontSize: 12, lineHeight: 1.55 }}>{item.connectionNotes}</p>
              <button onClick={() => setExpanded(open ? null : item.id)} aria-expanded={open} style={{ width: "100%", border: "1px solid #d9dced", borderRadius: 9, background: open ? "#f0efff" : "#fff", color: "#514aa4", padding: 10, fontWeight: 800 }}>{open ? "Masquer les prérequis" : "Voir le parcours de connexion"}</button>
              {open && <div style={{ marginTop: 12, padding: 12, background: "#f8f8fc", borderRadius: 10 }}>
                <strong style={{ fontSize: 12 }}>Étapes avant activation</strong>
                <ol style={{ paddingLeft: 18, margin: "8px 0", color: "#475467", fontSize: 12, lineHeight: 1.65 }}>{(prerequisites[item.id] || ["Autoriser le compte et les ressources nécessaires.", "Configurer les identifiants dans un stockage serveur sécurisé.", "Tester les permissions avant toute opération réelle."]).map((step) => <li key={step}>{step}</li>)}</ol>
                <small style={{ color: "#936000" }}>État honnête : aucune connexion OAuth ou clé API n'est déclarée active sans test dédié.</small>
              </div>}
            </article>;
          })}
        </div>
      </section>)}
      <p style={{ color: "#778092", fontSize: 11, lineHeight: 1.6 }}>Sécurité : aucune clé n'est affichée. Les opérations de déploiement, écriture, synchronisation et dépense doivent conserver une autorisation explicite et leurs propres contrôles.</p>
    </div>
  </main>;
}

function Stat({ label, value }: { label: string; value: number }) {
  return <article style={{ background: "#fff", border: "1px solid #e4e7ef", borderRadius: 13, padding: 16 }}>
    <p style={{ color: "#667085", fontSize: 11, margin: 0 }}>{label}</p><strong style={{ fontSize: 27, display: "block", marginTop: 7 }}>{value}</strong>
  </article>;
}
