"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { persistCurrentProjectArtifacts } from "@/lib/dossiers/project-bundle";
import {
  addWorkspaceRole,
  buildWorkspacePlan,
  getWorkspaceRoleSummary,
  getWorkspacePermissionLabel,
  setWorkspaceRoleEnabled,
  simulateWorkspaceAction,
  updateWorkspaceRole,
  type WorkspaceAccess,
  type WorkspacePlan,
} from "../../src/lib/merkora-core/screen-seven";
import type { SolutionProposal } from "../../src/lib/merkora-core/solution-proposal";
import { ScreenSevenVisualStudio } from "../../src/components/studio/screen-seven-visual-studio";
import { MerkoraProjectCopilot } from "../../src/components/studio/merkora-project-copilot";
import { buildScreenSevenVisualModel, validateScreenSevenReadiness, type ScreenSevenPalette } from "../../src/lib/merkora-core/screen-seven-visual";
import { expandTariffDomainIds } from "../../src/lib/merkora-core/tariff-domain-mapping";

const PROPOSAL_KEY = "merkora-v2-solution-proposal";
const PLAN_KEY = "merkora-v2-screen-seven-plan";
type ClientQuotePreview = {
  status?: string;
  customerTotalXof?: number;
  customerTotalGdj?: number;
  totalXof?: number;
  customerCanAccept?: boolean;
  lines?: Array<{
    itemId: string;
    label: string;
    quantity: number;
    unitPriceXof: number;
    unitLabel?: string;
    amountXof: number;
    status: string;
  }>;
};

type ClientTariffCatalogEntry = {
  id: string;
  label: string;
  capabilityId: string;
  domainIds: string[];
  billingMode: "fixed" | "variable" | "included" | "manual_review";
  unitPriceXof: number;
  unitLabel: string;
};

const styles: Record<string, React.CSSProperties> = {
  panel: { background: "#ffffff", border: "1px solid #dce4ee", borderRadius: 18, padding: 20, color: "#1f2937" },
  muted: { color: "#536176", lineHeight: 1.6 },
  button: { border: "1px solid #cbd5e1", borderRadius: 12, padding: "10px 14px", color: "#243247", background: "#f8fafc", cursor: "pointer" },
  field: { display: "grid", gap: 7, color: "#26364b", fontSize: 13 },
  input: { width: "100%", border: "1px solid #cbd5e1", borderRadius: 10, background: "#ffffff", color: "#172033", padding: "11px 12px" },
};

export default function WorkspaceDesignPage() {
  const [plan, setPlan] = useState<WorkspacePlan | null>(null);
  const [proposal, setProposal] = useState<SolutionProposal | null>(null);
  const [visualPalette, setVisualPalette] = useState<ScreenSevenPalette>("blue");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [submission, setSubmission] = useState<{
    id: string;
    project_title: string;
    admin_status: string;
    created_at: string;
    quotePreview?: ClientQuotePreview | null;
    pricingStatus?: { status?: string; note?: string; estimatedTotalXof?: number; estimatedTotalGdj?: number } | null;
    quotePublication?: { status?: string; quoteVersionId?: string; versionNumber?: number; customerTotalXof?: number; customerTotalGdj?: number } | null;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [tariffCatalog, setTariffCatalog] = useState<ClientTariffCatalogEntry[]>([]);
  const [tariffCatalogError, setTariffCatalogError] = useState("");
  const submissionLookupRef = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState("");
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [newRoleDescription, setNewRoleDescription] = useState("");
  const [newRoleAccess, setNewRoleAccess] = useState<WorkspaceAccess>("authenticated");
  const [newPermission, setNewPermission] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(PROPOSAL_KEY);
      const stored = raw ? JSON.parse(raw) as { proposal?: SolutionProposal } : null;
      const profile = stored?.proposal?.productProfile;
      if (stored?.proposal) setProposal(stored.proposal);
      if (!profile) {
        setProblem("La proposition de l'écran 06 est introuvable. Termine d'abord la composition du produit.");
        setLoaded(true);
        return;
      }
      const savedPlanRaw = window.sessionStorage.getItem(PLAN_KEY);
      const savedPlan = savedPlanRaw ? JSON.parse(savedPlanRaw) as WorkspacePlan : null;
      const initialPlan = savedPlan?.productTypeId === profile.productTypeId && savedPlan?.projectName === profile.projectName
        ? { ...savedPlan, events: Array.isArray(savedPlan.events) ? savedPlan.events.filter((event) => event.kind === "project_action") : [] }
        : buildWorkspacePlan(profile);
      setPlan(initialPlan);
      setSelectedRoleId(initialPlan.roles.find((role) => role.enabled)?.id ?? "");
      const savedPalette = window.sessionStorage.getItem("merkora-v2-screen-seven-palette") as ScreenSevenPalette | null;
      if (savedPalette && ["blue", "violet", "emerald", "amber", "rose", "teal", "slate"].includes(savedPalette)) setVisualPalette(savedPalette);
      const savedDevice = window.sessionStorage.getItem("merkora-v2-screen-seven-device");
      if (savedDevice === "tablet" || savedDevice === "mobile" || savedDevice === "desktop") setPreviewDevice(savedDevice);
    } catch {
      setProblem("Les informations de conception n'ont pas pu être lues dans cette session.");
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded || !proposal || !plan) return;
    const lookupId = ++submissionLookupRef.current;
    const query = new URLSearchParams({
      projectId: proposal.projectId,
      proposalVersion: String(proposal.version),
      workspaceVersion: String(plan.version),
      palette: visualPalette,
      device: previewDevice,
    });
    void fetch(`/api/client/design-submissions?${query.toString()}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as {
          request?: { id: string; project_title: string; admin_status: string; created_at: string } | null;
          quotePreview?: ClientQuotePreview | null;
          pricingStatus?: { status?: string; note?: string; estimatedTotalXof?: number; estimatedTotalGdj?: number } | null;
          quotePublication?: { status?: string; quoteVersionId?: string; versionNumber?: number; customerTotalXof?: number; customerTotalGdj?: number } | null;
        };
        if (lookupId === submissionLookupRef.current && response.ok) {
          setSubmission(body.request ? { ...body.request, quotePreview: body.quotePreview, pricingStatus: body.pricingStatus, quotePublication: body.quotePublication } : null);
        }
      })
      .catch(() => undefined);
    return () => { submissionLookupRef.current += 1; };
  }, [loaded, proposal?.projectId, proposal?.version, plan?.version, visualPalette, previewDevice]);

  useEffect(() => {
    if (!loaded || !proposal) return;
    let active = true;
    void fetch("/api/client/design-submissions?tariffCatalog=1", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as { tariffs?: ClientTariffCatalogEntry[]; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Catalogue tarifaire indisponible.");
        if (active) setTariffCatalog(Array.isArray(body.tariffs) ? body.tariffs : []);
      })
      .catch((error) => {
        if (active) setTariffCatalogError(error instanceof Error ? error.message : "Catalogue tarifaire indisponible.");
      });
    return () => { active = false; };
  }, [loaded, proposal?.projectId]);

  const selectedRole = useMemo(
    () => plan?.roles.find((role) => role.id === selectedRoleId) ?? plan?.roles[0] ?? null,
    [plan, selectedRoleId],
  );

  function variableTariffFor(component: SolutionProposal["components"][number]) {
    if (!proposal) return undefined;
    const normalize = (value: string) => value.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").trim().toLocaleLowerCase("fr").replace(/\\s+/g, " ");
    const productTariffDomains = expandTariffDomainIds(proposal.productProfile?.domainIds ?? []);
    return tariffCatalog.find((rule) =>
      rule.billingMode === "variable" &&
      normalize(rule.label) === normalize(component.title) &&
      (!rule.domainIds.length || rule.domainIds.some((domain) => productTariffDomains.includes(domain))),
    );
  }

  function updateComponentQuantity(componentId: string, tariff: ClientTariffCatalogEntry, rawValue: string) {
    const quantity = rawValue.trim() === "" ? undefined : Number(rawValue);
    if (quantity !== undefined && (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000)) return;
    setProposal((current) => {
      if (!current) return current;
      const next: SolutionProposal = {
        ...current,
        components: current.components.map((component) => component.id === componentId
          ? {
              ...component,
              pricing: {
                ...component.pricing,
                capabilityId: tariff.capabilityId,
                tariffRuleId: tariff.id,
                ...(quantity === undefined ? { quantity: undefined } : { quantity }),
              },
            }
          : component),
      };
      try { window.sessionStorage.setItem(PROPOSAL_KEY, JSON.stringify({ proposal: next })); } catch { /* keep the current screen usable */ }
      return next;
    });
  }

  function persist(next: WorkspacePlan) {
    const designChanged = next.version !== plan?.version;
    setPlan(next);
    if (designChanged) {
      setSubmission(null);
      setSubmissionError("");
    }
    try {
      window.sessionStorage.setItem(PLAN_KEY, JSON.stringify(next));
    } catch {
      setNotice("Les changements sont visibles, mais le navigateur n'a pas pu les conserver.");
    }
    if (proposal) {
      void persistCurrentProjectArtifacts({
        solutionProposal: proposal,
        workspacePlan: next,
        visualModel: buildScreenSevenVisualModel(proposal, next, visualPalette),
        visualSettings: { palette: visualPalette, device: previewDevice },
      }).then((result) => {
        if (result?.sync.status === "conflict") setNotice("Une version différente du dossier existe sur le cloud. Tes modifications locales sont conservées.");
      });
    }
  }

  function updateRoleLabel(roleId: string, label: string) {
    if (!plan) return;
    persist(updateWorkspaceRole(plan, roleId, { label }));
  }

  function togglePermission(permission: string) {
    if (!plan || !selectedRole) return;
    const permissions = selectedRole.permissions.includes(permission)
      ? selectedRole.permissions.filter((item) => item !== permission)
      : [...selectedRole.permissions, permission];
    persist(updateWorkspaceRole(plan, selectedRole.id, { permissions }));
  }

  function addRole() {
    if (!plan || !newRoleLabel.trim()) return;
    const id = newRoleLabel.trim().toLocaleLowerCase("fr")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    try {
      const next = addWorkspaceRole(plan, {
        id,
        label: newRoleLabel.trim(),
        description: newRoleDescription.trim() || "Espace personnalisé à définir.",
        access: newRoleAccess,
        permissions: ["view_assigned_information"],
      });
      persist(next);
      setSelectedRoleId(id);
      setNewRoleLabel("");
      setNewRoleDescription("");
      setNotice("Le nouvel espace a été ajouté à ton organisation.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Impossible d'ajouter ce profil.");
    }
  }

  function runDemo(actionTitle: string) {
    if (!plan || !selectedRole) return;
    persist(simulateWorkspaceAction(plan, "project_action", actionTitle, selectedRole.id));
    setNotice("Simulation de cette fonctionnalité enregistrée dans l'aperçu uniquement.");
  }

  async function submitDesign() {
    if (!proposal || !plan || isSubmitting || submission) return;
    const readinessIssues = validateScreenSevenReadiness(buildScreenSevenVisualModel(proposal, plan, visualPalette));
    if (readinessIssues.length > 0) {
      setSubmissionError("La maquette n'est pas prête à être transmise : " + readinessIssues.join(" "));
      return;
    }
    submissionLookupRef.current += 1;
    setIsSubmitting(true);
    setSubmissionError("");
    try {
      const response = await fetch("/api/client/design-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proposal, plan, palette: visualPalette, device: previewDevice }),
      });
      const body = await response.json().catch(() => ({})) as {
        request?: { id: string; project_title: string; admin_status: string; created_at: string };
        alreadySubmitted?: boolean;
        error?: string;
        quotePreview?: ClientQuotePreview | null;
        pricingStatus?: { status?: string; note?: string; estimatedTotalXof?: number; estimatedTotalGdj?: number } | null;
        quotePublication?: { status?: string; quoteVersionId?: string; versionNumber?: number; customerTotalXof?: number; customerTotalGdj?: number } | null;
      };
      if (!response.ok || !body.request) {
        throw new Error(body.error ?? "La transmission du dossier au PCTD a échoué.");
      }
      setSubmission({ ...body.request, quotePreview: body.quotePreview, pricingStatus: body.pricingStatus, quotePublication: body.quotePublication });
      setNotice(body.alreadySubmitted
        ? "Cette version de ta maquette avait déjà été transmise. Le suivi existant a été retrouvé."
        : "Ta maquette validée et ton dossier ont été transmis au PCTD.");
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : "Impossible de transmettre le dossier pour le moment.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const enabledCount = plan?.roles.filter((role) => role.enabled).length ?? 0;
  const readinessIssues = proposal && plan ? validateScreenSevenReadiness(buildScreenSevenVisualModel(proposal, plan, visualPalette)) : [];
  const selectedEvents = plan?.events.filter((event) => selectedRole && event.visibleToRoleIds.includes(selectedRole.id)) ?? [];

  return (
    <main className="mk-v2-page mk-stage-page" style={{ minHeight: "100vh" }}>
      <div className="mk-v2-noise" aria-hidden="true" />
      <header className="mk-header">
        <a className="mk-brand" href="/" aria-label="MerKora GDJ, accueil">
          <span className="mk-brand-mark">M</span>
          <span><strong>MerKora</strong><small>GUIDED DIGITAL JOURNEY · V2</small></span>
        </a>
        <a className="mk-back-link" href="/solution-proposal">← Retour à l'écran 06</a>
      </header>

      <section className="mk-stage-shell" style={{ maxWidth: 1180 }}>
        <div className="mk-stage-heading">
          <div className="mk-stage-steps">
            <span className="done">01 · Entrée</span><span className="done">02 · Conversation</span>
            <span className="done">03 · Compréhension</span><span className="done">04 · Diagnostic</span>
            <span className="done">05 · Définition</span><span className="done">06 · Solution</span>
            <span className="active">07 · Maquette et simulation</span>
          </div>
          <span className="mk-eyebrow"><span /> ÉTAPE 07 · STUDIO VISUEL ET SIMULATION DU PRODUIT</span>
          <h1>Découvrons et testons<br /><em>ton futur produit.</em></h1>
          <p>MerKora transforme les choix et fonctions de ton dossier en une maquette visuelle personnalisée. Tu peux explorer les pages, changer les couleurs, passer de l'ordinateur au téléphone, modifier les espaces et tester les interactions. Rien n'est figé sans ta validation.</p>
        </div>

        {!loaded && <section className="mk-stage-empty"><p>Préparation des espaces du produit…</p></section>}
        {loaded && problem && (
          <section className="mk-stage-empty">
            <h2>Le produit n'est pas encore prêt pour cette étape</h2><p>{problem}</p>
            <a className="mk-continue-button" href="/solution-proposal">Revenir à l'écran 06 <span>→</span></a>
          </section>
        )}

        {loaded && plan && (
          <div style={{ display: "grid", gap: 20 }}>
            <section style={styles.panel}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
                <div><span className="mk-summary-kicker">ORGANISATION PROPOSÉE · MODIFIABLE</span><h2 style={{ margin: "8px 0" }}>{plan.projectName}</h2><p style={styles.muted}>Le propriétaire dispose d'un espace privé. Les autres profils ont uniquement les accès qui leur sont attribués.</p></div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <span className="mk-solution-count">{enabledCount} espace(s) actif(s)</span><span className="mk-solution-count">{plan.events.length} simulation(s)</span>
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 9, marginTop: 18 }}>
                {plan.roles.map((role) => (
                  <button key={role.id} type="button" aria-pressed={selectedRoleId === role.id} onClick={() => setSelectedRoleId(role.id)}
                    style={{ ...styles.button, opacity: role.enabled ? 1 : .48, borderColor: selectedRoleId === role.id ? "#3278ce" : "#cbd5e1", background: selectedRoleId === role.id ? "#edf4ff" : "#f8fafc" }}>
                    <strong>{role.label}</strong><small style={{ display: "block", marginTop: 4, opacity: .72 }}>{role.access === "public" ? "Public" : role.scope === "owner" ? "Propriétaire" : role.scope === "operational" ? "Équipe" : "Utilisateur"}</small>
                  </button>
                ))}
              </div>
            </section>

            {proposal && <ScreenSevenVisualStudio
              proposal={proposal}
              plan={plan}
              selectedRoleId={selectedRoleId}
              onSelectRole={setSelectedRoleId}
              palette={visualPalette}
              onPaletteChange={(next) => {
                setVisualPalette(next);
                setSubmission(null);
                setSubmissionError("");
                try { window.sessionStorage.setItem("merkora-v2-screen-seven-palette", next); } catch { setNotice("La couleur est appliquée à cet aperçu, mais n'a pas pu être conservée dans cette session."); }
                if (proposal && plan) {
                  void persistCurrentProjectArtifacts({
                    solutionProposal: proposal,
                    workspacePlan: plan,
                    visualModel: buildScreenSevenVisualModel(proposal, plan, next),
                    visualSettings: { palette: next, device: previewDevice },
                  });
                }
              }}
              device={previewDevice}
              onDeviceChange={(next) => {
                setPreviewDevice(next);
                setSubmission(null);
                setSubmissionError("");
                try { window.sessionStorage.setItem("merkora-v2-screen-seven-device", next); } catch { setNotice("L'appareil est appliqué à cet aperçu, mais n'a pas pu être conservé dans cette session."); }
                if (proposal && plan) {
                  void persistCurrentProjectArtifacts({
                    solutionProposal: proposal,
                    workspacePlan: plan,
                    visualModel: buildScreenSevenVisualModel(proposal, plan, visualPalette),
                    visualSettings: { palette: visualPalette, device: next },
                  });
                }
              }}
            />}
            {proposal && <MerkoraProjectCopilot projectId={proposal.projectId} projectTitle={proposal.title} />}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,340px),1fr))", gap: 20 }}>
              <section style={styles.panel}>
                <span className="mk-summary-kicker">ESPACE SÉLECTIONNÉ</span>
                {selectedRole ? (
                  <>
                    <h2 style={{ margin: "8px 0" }}>{selectedRole.label}</h2>
                    <p style={styles.muted}>{selectedRole.description}</p>
                    <p style={{ fontSize: 12, opacity: .7 }}>{getWorkspaceRoleSummary(selectedRole)}</p>
                    <label style={{ ...styles.field, marginTop: 16 }}>Nom de cet espace
                      <input style={styles.input} value={selectedRole.label} onChange={(event) => updateRoleLabel(selectedRole.id, event.target.value)} />
                    </label>
                    <label style={{ ...styles.field, marginTop: 14 }}>Description
                      <textarea style={{ ...styles.input, minHeight: 76 }} value={selectedRole.description} onChange={(event) => {
                        if (plan) persist(updateWorkspaceRole(plan, selectedRole.id, { description: event.target.value }));
                      }} />
                    </label>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", marginTop: 16 }}>
                      <strong>Activer cet espace</strong>
                      <input type="checkbox" aria-label="Activer cet espace" checked={selectedRole.enabled} disabled={selectedRole.id === "project_owner_admin"} onChange={(event) => {
                        if (!plan) return;
                        persist(setWorkspaceRoleEnabled(plan, selectedRole.id, event.target.checked));
                      }} />
                    </div>
                    <div style={{ marginTop: 20 }}>
                      <strong>Permissions de ce profil</strong>
                      <p style={styles.muted}>Coche uniquement les actions que ce profil est autorisé à effectuer.</p>
                      <div style={{ display: "grid", gap: 9, marginTop: 10 }}>
                        {selectedRole.permissions.map((permission) => (
                          <label key={permission} style={{ display: "flex", gap: 9, alignItems: "center" }}>
                            <input type="checkbox" checked onChange={() => togglePermission(permission)} />
                            <span>{getWorkspacePermissionLabel(permission)}</span>
                          </label>
                        ))}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          <input style={{ ...styles.input, flex: "1 1 180px" }} value={newPermission} onChange={(event) => setNewPermission(event.target.value)} placeholder="Nouvelle permission" />
                          <button type="button" style={styles.button} disabled={!newPermission.trim()} onClick={() => {
                            if (!plan || !selectedRole || !newPermission.trim()) return;
                            const permission = newPermission.trim().toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
                            if (!permission || selectedRole.permissions.includes(permission)) return;
                            persist(updateWorkspaceRole(plan, selectedRole.id, { permissions: [...selectedRole.permissions, permission] }));
                            setNewPermission("");
                          }}>Ajouter</button>
                        </div>
                      </div>
                    </div>
                    <div style={{ marginTop: 16, borderTop: "1px solid #e3e8f0", paddingTop: 12 }}>
                      <strong>Événements visibles dans cet espace</strong>
                      {selectedEvents.length === 0 ? <p style={styles.muted}>Aucun événement simulé pour ce profil.</p> : selectedEvents.map((event) => <p key={event.id} style={{ ...styles.muted, marginBottom: 6 }}>• {event.title}</p>)}
                    </div>
                  </>
                ) : <p style={styles.muted}>Sélectionne un profil.</p>}
              </section>

              <section style={styles.panel}>
                <span className="mk-summary-kicker">LIBERTÉ DE CONSTRUCTION</span>
                <h2 style={{ margin: "8px 0" }}>Ajouter un nouvel espace</h2>
                <p style={styles.muted}>Crée un profil supplémentaire lorsque ton activité comporte un rôle qui n'est pas encore représenté.</p>
                <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
                  <label style={styles.field}>Nom du profil<input style={styles.input} value={newRoleLabel} onChange={(event) => setNewRoleLabel(event.target.value)} placeholder="Ex. : Livreur, superviseur…" /></label>
                  <label style={styles.field}>Responsabilité<textarea style={{ ...styles.input, minHeight: 76 }} value={newRoleDescription} onChange={(event) => setNewRoleDescription(event.target.value)} placeholder="Que doit faire cette personne ?" /></label>
                  <label style={styles.field}>Accès
                    <select style={styles.input} value={newRoleAccess} onChange={(event) => setNewRoleAccess(event.target.value as WorkspaceAccess)}>
                      <option value="authenticated">Compte utilisateur requis</option><option value="public">Accessible au public</option><option value="private">Accès privé / invitation</option>
                    </select>
                  </label>
                  <button type="button" style={styles.button} onClick={addRole} disabled={!newRoleLabel.trim()}>+ Ajouter cet espace</button>
                </div>
                <div style={{ marginTop: 24, borderTop: "1px solid #e3e8f0", paddingTop: 16 }}>
                  <span className="mk-summary-kicker">SIMULER LES INTERACTIONS</span>
                  <p style={styles.muted}>Ces actions sont fictives et restent dans la prévisualisation. Elles montrent quels espaces reçoivent chaque événement.</p>
                  <div style={{ display: "grid", gap: 9 }}>
                    {(proposal?.components ?? []).filter((component) => component.status !== "rejected").slice(0, 5).map((component) => (
                      <button key={component.id} type="button" style={styles.button} onClick={() => runDemo(component.title)}>
                        Tester : {component.title}
                      </button>
                    ))}
                    {(proposal?.components ?? []).every((component) => component.status === "rejected") && <p style={styles.muted}>Aucune fonctionnalité n'est disponible pour une simulation. Reviens à l'écran 06 pour compléter la définition.</p>}
                  </div>
                </div>
              </section>
            </div>

            <section style={styles.panel}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <div><span className="mk-summary-kicker">JOURNAL DE SIMULATION</span><h2 style={{ margin: "8px 0" }}>Ce qui circule entre les espaces</h2></div>
                <button type="button" style={styles.button} onClick={() => persist({ ...plan, events: [], version: plan.version + 1 })} disabled={plan.events.length === 0}>Effacer les simulations</button>
              </div>
              {plan.events.length === 0 ? <p style={styles.muted}>Lance une simulation pour observer la circulation des informations entre les profils.</p> : (
                <div style={{ display: "grid", gap: 12 }}>
                  {plan.events.map((event) => (
                    <article key={event.id} style={{ borderTop: "1px solid #e3e8f0", paddingTop: 12 }}>
                      <strong>{event.title}</strong><p style={styles.muted}>{event.description}</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                        {event.visibleToRoleIds.map((id) => <span className="mk-solution-count" key={id}>{plan.roles.find((role) => role.id === id)?.label ?? id}</span>)}
                        {event.visibleToRoleIds.length === 0 && <span style={styles.muted}>Aucun espace actif destinataire</span>}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {proposal && proposal.components.some((component) =>
              (component.status === "accepted" || component.status === "modified") && variableTariffFor(component)
            ) && (
              <section style={styles.panel}>
                <span className="mk-summary-kicker">QUANTITÉS ET TARIFS VARIABLES</span>
                <h2 style={{ margin: "8px 0" }}>Précisons les quantités utiles au devis</h2>
                <p style={styles.muted}>Pour les prestations tarifées à l'unité, indique la quantité réelle. Le montant sera calculé automatiquement à partir du tarif actif ; une quantité manquante empêchera la publication automatique plutôt que de produire un prix approximatif.</p>
                <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
                  {proposal.components.map((component) => {
                    if (component.status !== "accepted" && component.status !== "modified") return null;
                    const tariff = variableTariffFor(component);
                    if (!tariff) return null;
                    const quantity = component.pricing?.quantity;
                    return (
                      <label key={component.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(110px,180px)", gap: 12, alignItems: "center", border: "1px solid #e1e8ef", borderRadius: 12, padding: 12 }}>
                        <span>
                          <strong>{component.title}</strong>
                          <small style={{ display: "block", color: "#64748b", marginTop: 4 }}>{tariff.unitPriceXof.toLocaleString("fr-FR")} FCFA / {tariff.unitLabel}</small>
                        </span>
                        <span style={{ display: "grid", gap: 5 }}>
                          <small style={{ color: "#64748b" }}>Quantité</small>
                          <input
                            type="number"
                            min={1}
                            max={100000}
                            step={1}
                            inputMode="numeric"
                            value={quantity ?? ""}
                            placeholder="À préciser"
                            onChange={(event) => updateComponentQuantity(component.id, tariff, event.target.value)}
                            style={{ ...styles.input, padding: "9px 10px" }}
                          />
                        </span>
                      </label>
                    );
                  })}
                </div>
                {tariffCatalogError && <p role="alert" style={{ color: "#a33a2b", fontSize: 12 }}>{tariffCatalogError}</p>}
              </section>
            )}

            <section style={styles.panel}>
              <span className="mk-summary-kicker">VALIDATION ET TRANSMISSION AU PCTD</span>
              <h2 style={{ margin: "8px 0" }}>Ta maquette est-elle prête ?</h2>
              <p style={styles.muted}>Quand tu valides, MerKora enregistre une version de ta proposition, des espaces, des rôles, des permissions et de tes choix visuels. Le dossier est alors transmis à l'équipe commerciale pour étude et préparation du devis.</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10, margin: "18px 0" }}>
                <div><strong>1. Maquette validée</strong><p style={styles.muted}>Tes choix de conception sont figés dans une version datée.</p><span className="mk-solution-count">{submission ? "Enregistrée" : "À valider"}</span></div>
                <div><strong>2. Dossier transmis au PCTD</strong><p style={styles.muted}>L'équipe reçoit le dossier et définit le périmètre commercial à partir des tarifs administrés.</p><span className="mk-solution-count">{submission ? "Transmis" : "En attente"}</span></div>
                <div><strong>3. Devis et paiement</strong><p style={styles.muted}>Le moteur calcule les prestations à partir des tarifs actifs. Un devis complet est publié automatiquement ; seules les exceptions passent en vérification.</p><span className="mk-solution-count">{submission?.quotePublication?.status === "published" ? "Devis publié" : submission?.pricingStatus?.status === "needs_pricing_review" ? "Vérification nécessaire" : submission ? "Calcul effectué" : "Après validation"}</span></div>
              </div>
              {submission ? (
                <div role="status" style={{ border: "1px solid #b8dfce", borderRadius: 12, padding: 14, background: "#f1faf5" }}>
                  <strong>Dossier transmis au PCTD</strong>
                  <p style={styles.muted}>Référence : {submission.id}</p>
                  <p style={styles.muted}>Statut administratif : {submission.admin_status}. Tu retrouveras la suite dans ton espace Devis.</p>
                  {submission.quotePublication?.status === "published" ? (
                    <p style={{ ...styles.muted, fontWeight: 800, color: "#176b58" }}>Devis automatique publié · Version {submission.quotePublication.versionNumber ?? 1} · {Number(submission.quotePublication.customerTotalGdj ?? submission.quotePreview?.customerTotalGdj ?? 0).toLocaleString("fr-FR")} GDJ ({Number(submission.quotePublication.customerTotalXof ?? submission.quotePreview?.customerTotalXof ?? 0).toLocaleString("fr-FR")} FCFA).</p>
                  ) : submission.quotePreview ? (
                    <p style={{ ...styles.muted, fontWeight: 700 }}>{submission.pricingStatus?.note ?? "Estimation préparée."} {submission.quotePreview.status === "ready" ? `Montant calculé : ${Number(submission.quotePreview.customerTotalGdj ?? 0).toLocaleString("fr-FR")} GDJ.` : "Le PCTD doit compléter les règles tarifaires manquantes."}</p>
                  ) : null}
                  {submission.quotePreview?.lines && submission.quotePreview.lines.length > 0 && (
                    <div style={{ display: "grid", gap: 7, marginTop: 12 }}>
                      <strong style={{ fontSize: 12 }}>Détail du calcul</strong>
                      {submission.quotePreview.lines.map((line) => (
                        <div key={line.itemId} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid #dce9e2", paddingTop: 7, fontSize: 12 }}>
                          <span>{line.label} · {line.quantity} {line.unitLabel ?? "unité"} × {Number(line.unitPriceXof ?? 0).toLocaleString("fr-FR")} FCFA</span>
                          <strong>{line.status === "requires_review" ? "À vérifier" : line.status === "included" ? "Inclus" : `${Number(line.amountXof ?? 0).toLocaleString("fr-FR")} FCFA`}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <button type="button" className="mk-continue-button" onClick={() => void submitDesign()} disabled={isSubmitting || readinessIssues.length > 0}>
                  {isSubmitting ? "Transmission du dossier…" : readinessIssues.length > 0 ? "Corrige la maquette avant transmission" : "Je valide ma maquette et transmets mon dossier au PCTD"} <span>→</span>
                </button>
              )}
              {readinessIssues.length > 0 && !submission && <div role="alert" style={{ border: "1px solid #e9c5a9", background: "#fff8f2", borderRadius: 10, padding: 12, color: "#8a3f1d", marginTop: 12 }}><strong>Contrôle de la maquette</strong><ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>{readinessIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
              {submissionError && <p role="alert" style={{ color: "#a33a2b", marginTop: 12 }}>{submissionError}</p>}
              <p style={{ ...styles.muted, marginTop: 14 }}>Important : cette validation ne lance pas la réalisation et ne déclenche aucun paiement. La Fabrique ne recevra le projet qu'après acceptation du devis, paiement GDJ confirmé et contrôles requis.</p>
            </section>
            {notice && <p className="mk-stage-notice" role="status">{notice}</p>}
          </div>
        )}
      </section>
      <footer className="mk-footer"><span><b>MerKora GDJ</b> · Concevoir, tester, valider.</span><span>Le client garde le contrôle.</span></footer>
    </main>
  );
}
