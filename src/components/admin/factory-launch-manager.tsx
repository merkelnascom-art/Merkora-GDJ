"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type TaskPlanView = {
  job?: { id: string; status: string; planVersion: number };
  build?: {
    result: string | null; stage: string | null; implementationLevel: string | null;
    taskGraphComplete: boolean; awaitingHumanApproval: boolean; deliveryRequiresHumanReview: boolean;
    sourceDigest: string | null; reportDigest: string | null;
    deliveryApprovedAt: string | null; deliveredAt: string | null;
  };
  taskPlan?: {
    rationale?: string;
    assumptions?: string[];
    openQuestions?: string[];
    tasks?: Array<{
      key: string; kind: string; title: string; objective: string; instructions: string;
      dependsOn: string[]; requirementIds: string[]; inputs: string[]; outputs: string[];
      acceptanceCriteria: string[]; externalSideEffect: boolean;
    }>;
  } | null;
  taskPlanDigest?: string | null;
  taskPlannerModel?: string | null;
  tasks?: Array<{ task_key: string; state: string; dependencies: string[] }>;
};

type HandoffRow = {
  outboxId: string;
  requestId: string;
  projectId: string | null;
  projectTitle: string;
  clientUserId: string;
  invoiceNumber: string;
  totalXof: number;
  status: string;
  launchMode: "automatic" | "staff_required" | null;
  budgetApproved: boolean;
  budgetLimitXof: number | null;
};

const money = (amount: number) => new Intl.NumberFormat("fr-FR").format(amount);

export function FactoryLaunchManager({ rows }: { rows: HandoffRow[] }) {
  const router = useRouter();
  const [modes, setModes] = useState<Record<string, "automatic" | "staff_required">>({});
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [confirmBudget, setConfirmBudget] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [plans, setPlans] = useState<Record<string, { version: number; payload: { includedScope?: unknown[] }; payload_digest: string }>>({});
  const [planBusy, setPlanBusy] = useState("");
  const [planApprovals, setPlanApprovals] = useState<Record<string, Record<string, boolean>>>({});
  const [taskPlans, setTaskPlans] = useState<Record<string, TaskPlanView>>({});
  const [reviewLinks, setReviewLinks] = useState<Record<string, { applicationArchive: string; sourceManifest: string; verificationReport: string }>>({});


  useEffect(() => {
    let active = true;
    async function loadPlans() {
      const entries = await Promise.all(rows.filter(row => row.projectId).map(async row => {
        try {
          const response = await fetch("/api/admin/factory/projects/" + encodeURIComponent(row.projectId!) + "/plan", { cache: "no-store" });
          if (!response.ok) return null;
          let body = await response.json();
          if (!body.plan) {
            const generated = await fetch("/api/admin/factory/projects/" + encodeURIComponent(row.projectId!) + "/plan", { method: "POST" });
            if (!generated.ok) return null;
            body = await generated.json();
          }
          const approvals = Object.fromEntries((Array.isArray(body.approvals) ? body.approvals : []).filter((item: { decision?: string }) => item.decision === "approved").map((item: { approval_kind: string }) => [item.approval_kind, true]));
          let taskPlan: TaskPlanView = {};
          try {
            const taskResponse = await fetch("/api/admin/factory/projects/" + encodeURIComponent(row.projectId!) + "/task-plan", { cache: "no-store" });
            if (taskResponse.ok) taskPlan = await taskResponse.json();
          } catch { /* The task plan may not exist until the dispatcher runs. */ }
          return { requestId: row.requestId, plan: body.plan, approvals, taskPlan };
        } catch { return null; }
      }));
      if (!active) return;
      setPlans(current => { const next = { ...current }; for (const item of entries) if (item) next[item.requestId] = item.plan; return next; });
      setPlanApprovals(current => { const next = { ...current }; for (const item of entries) if (item) next[item.requestId] = item.approvals; return next; });
      setTaskPlans(current => { const next = { ...current }; for (const item of entries) if (item) next[item.requestId] = item.taskPlan; return next; });
    }
    void loadPlans();
    return () => { active = false; };
  }, [rows]);
  async function preparePlan(row: HandoffRow) {
    if (!row.projectId) { setError("Ce dossier n'est pas encore relié à un projet durable."); return; }
    setPlanBusy("plan:" + row.requestId); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/factory/projects/${encodeURIComponent(row.projectId)}/plan`, { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Préparation du plan impossible.");
      setPlans(current => ({ ...current, [row.requestId]: body.plan }));
      setMessage("Version " + body.plan.version + " du plan enregistrée à partir des éléments validés du dossier. Elle attend la confirmation du client.");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Préparation du plan impossible."); }
    finally { setPlanBusy(""); }
  }

  async function approvePlan(row: HandoffRow, approvalKind: "admin_review" | "execution_authorization") {
    const plan = plans[row.requestId];
    if (!row.projectId || !plan) { setError("Prépare d'abord le plan de fabrication."); return; }
    setPlanBusy(approvalKind + ":" + row.requestId); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/factory/projects/${encodeURIComponent(row.projectId)}/approvals`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planVersion: plan.version, approvalKind, decision: "approved" }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Validation administrative impossible.");
      setPlanApprovals(current => ({ ...current, [row.requestId]: { ...(current[row.requestId] ?? {}), [approvalKind]: true } }));
      setMessage(approvalKind === "admin_review" ? "Revue administrative enregistrée pour cette version du plan." : "Autorisation d'exécution enregistrée pour cette version du plan.");
      await configure(row);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Validation impossible."); }
    finally { setPlanBusy(""); }
  }

  async function loadDeliveryReview(row: HandoffRow) {
    const job = taskPlans[row.requestId]?.job;
    if (!row.projectId || !job?.id) {
      setError("Aucun travail de fabrication à examiner.");
      return;
    }
    setPlanBusy("review:" + row.requestId); setError(""); setMessage("");
    try {
      const response = await fetch(
        `/api/admin/factory/projects/${encodeURIComponent(row.projectId)}/delivery?jobId=${encodeURIComponent(job.id)}`,
        { cache: "no-store" },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.artifacts) throw new Error(body.error ?? "Les preuves de fabrication sont indisponibles.");
      setReviewLinks(current => ({ ...current, [row.requestId]: body.artifacts }));
      setMessage("Preuves sécurisées chargées pour la revue humaine. Les liens expirent après dix minutes.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Lecture des preuves impossible.");
    } finally {
      setPlanBusy("");
    }
  }

  async function approveDelivery(row: HandoffRow) {
    const taskPlanView = taskPlans[row.requestId];
    if (!row.projectId || !taskPlanView?.job?.id) {
      setError("Aucun travail de fabrication à faire examiner.");
      return;
    }
    setPlanBusy("delivery:" + row.requestId); setError(""); setMessage("");
    try {
      const response = await fetch(
        `/api/admin/factory/projects/${encodeURIComponent(row.projectId)}/delivery`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: taskPlanView.job.id }),
        },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La revue finale n'a pas pu être enregistrée.");
      const refreshed = await fetch(
        `/api/admin/factory/projects/${encodeURIComponent(row.projectId)}/task-plan`,
        { cache: "no-store" },
      );
      if (refreshed.ok) {
        const latest = await refreshed.json();
        setTaskPlans(current => ({ ...current, [row.requestId]: latest }));
      }
      setMessage("Revue humaine validée. Les livrables sont maintenant disponibles dans l'espace du client.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "La revue finale a échoué.");
    } finally {
      setPlanBusy("");
    }
  }

  async function configure(row: HandoffRow, staffActionRequested = false) {
    const mode = modes[row.requestId] ?? row.launchMode ?? "automatic";
    const approved = confirmBudget[row.requestId] ?? row.budgetApproved;
    const limit = Number(limits[row.requestId] ?? row.budgetLimitXof ?? 0);
    if (approved && (!Number.isSafeInteger(limit) || limit <= 0)) {
      setError("Saisis un plafond positif avant d'autoriser le budget externe.");
      return;
    }

    setBusy(row.requestId);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/requests/${row.requestId}/factory-launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          launchMode: mode,
          confirmExternalBudget: approved,
          staffActionRequested,
          ...(approved ? { dispatchBudgetLimitXof: limit } : {}),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Configuration du lancement impossible.");
      const statuses = Array.isArray(result.dispatch)
        ? result.dispatch.map((item: { status?: string; dispatcherError?: string; reason?: string; message?: string; taskCount?: number }) =>
            [item.status, item.reason, item.message, item.taskCount ? `${item.taskCount} tâche(s) analysée(s)` : "", item.dispatcherError].filter(Boolean).join(" — "),
          ).filter(Boolean).join(" | ")
        : "";
      if (row.projectId) {
        const taskResponse = await fetch(`/api/admin/factory/projects/${encodeURIComponent(row.projectId)}/task-plan`, { cache: "no-store" });
        if (taskResponse.ok) {
          const taskBody = await taskResponse.json();
          setTaskPlans(current => ({ ...current, [row.requestId]: taskBody }));
        }
      }
      setMessage(statuses
        ? `Configuration enregistrée. État de transmission : ${statuses}.`
        : "Configuration enregistrée. Le dossier reste en attente des validations ou autorisations manquantes.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible d'enregistrer la configuration.");
    } finally {
      setBusy("");
    }
  }



  return (
    <section style={{ display: "grid", gap: 14 }}>
      {error && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ed", color: "#9b3328", fontSize: 12 }}>{error}</p>}
      {message && <p role="status" style={{ padding: 12, borderRadius: 9, background: "#eaf5ef", color: "#176b58", fontSize: 12 }}>{message}</p>}
      {!rows.length && <article style={panel}><h2 style={{ marginTop: 0 }}>Aucun lancement GDJ en attente</h2><p style={{ color: "#667c84", lineHeight: 1.6 }}>Les dossiers apparaîtront ici après un paiement GDJ confirmé. Les factures et paiements existants ne sont pas modifiés par cette page.</p></article>}
      {rows.map(row => {
        const mode = modes[row.requestId] ?? row.launchMode ?? "automatic";
        const approved = confirmBudget[row.requestId] ?? row.budgetApproved;
        const statusCanStaffTrigger = row.status === "awaiting_staff";
        const plan = plans[row.requestId];
        const taskPlanView = taskPlans[row.requestId];
        return (
          <article key={row.outboxId} style={panel}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ color: "#19745e", fontSize: 10, fontWeight: 800, letterSpacing: 1 }}>TRANSMISSION GDJ · {row.invoiceNumber}</div>
                <h2 style={{ margin: "7px 0", color: "#173642", fontSize: 19 }}>{row.projectTitle || "Projet sans titre"}</h2>
                <p style={{ margin: 0, color: "#6a8088", fontSize: 11 }}>Projet : {row.projectId ?? "Non relié"} · Client : {row.clientUserId}</p>
              </div>
              <span style={{ alignSelf: "start", borderRadius: 99, padding: "7px 10px", background: "#eef3f4", color: "#31545f", fontSize: 11, fontWeight: 800 }}>{row.status}</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 18, margin: "16px 0", color: "#536c75", fontSize: 12 }}>
              <span>Facture : <strong>{money(row.totalXof)} FCFA</strong></span>
              <span>Équivalent : <strong>{money(row.totalXof * 4)} GDJ</strong></span>
              <span>Budget externe : <strong>{row.budgetApproved ? `budget déclaré : ${money(row.budgetLimitXof ?? 0)} FCFA` : "non autorisé"}</strong></span>
            </div>

            <div style={{ marginTop: 12, padding: 13, border: "1px solid #dce6e8", borderRadius: 10, background: "#f8fafb", display: "grid", gap: 9 }}>
              <strong style={{ color: "#173642", fontSize: 12 }}>Orchestration du plan de fabrication</strong>
              <p style={{ margin: 0, color: "#607781", fontSize: 11, lineHeight: 1.55 }}>Prépare une version depuis les preuves validées du dossier. Les validations client et administratives restent séparées et liées aux empreintes de cette version.</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button type="button" disabled={planBusy === "plan:" + row.requestId} onClick={() => void preparePlan(row)} style={secondary}>
                  {planBusy === "plan:" + row.requestId ? "Préparation…" : "Préparer / actualiser le plan"}
                </button>
                {plan && <>
                  <button type="button" disabled={!!planBusy} onClick={() => void approvePlan(row, "admin_review")} style={secondary}>Valider la revue administrative · V{plan.version}</button>
                  <button type="button" disabled={!!planBusy} onClick={() => void approvePlan(row, "execution_authorization")} style={secondary}>Autoriser l'exécution · V{plans[row.requestId].version}</button>
                </>}
              </div>
              {plan && <span style={{ color: "#536c75", fontSize: 10 }}>Plan V{plan.version} · {Array.isArray(plan.payload.includedScope) ? plan.payload.includedScope.length : 0} éléments · client : {planApprovals[row.requestId]?.client_scope ? "confirmé" : "en attente"} · revue admin : {planApprovals[row.requestId]?.admin_review ? "validée" : "en attente"} · exécution : {planApprovals[row.requestId]?.execution_authorization ? "autorisée" : "en attente"} · empreinte {plan.payload_digest.slice(0, 12)}…</span>}
              {taskPlanView?.taskPlan && <div style={{ display: "grid", gap: 10, marginTop: 10, padding: 12, border: "1px solid #d7e3e6", borderRadius: 9, background: "#fff" }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <strong style={{ color: "#173642", fontSize: 12 }}>Découpage autonome proposé par MerKora</strong>
                  <span style={{ color: "#536c75", fontSize: 10 }}>{taskPlanView.taskPlan.tasks?.length ?? 0} tâche(s) · {taskPlanView.job?.status ?? "plan enregistré"}</span>
                </div>
                {taskPlanView.taskPlannerModel && <span style={{ color: "#607781", fontSize: 10 }}>Modèle : {taskPlanView.taskPlannerModel} · empreinte : {(taskPlanView.taskPlanDigest ?? "").slice(0, 12)}…</span>}
                {taskPlanView.taskPlan.rationale && <p style={{ margin: 0, color: "#536c75", fontSize: 11, lineHeight: 1.55 }}>{taskPlanView.taskPlan.rationale}</p>}
                <div style={{ display: "grid", gap: 8 }}>
                  {(taskPlanView.taskPlan.tasks ?? []).map(task => {
                    const state = taskPlanView.tasks?.find(item => item.task_key === task.key)?.state ?? "not_started";
                    return <div key={task.key} style={{ padding: 10, borderRadius: 8, background: "#f6f9fa", border: "1px solid #e3ebed" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ color: "#173642", fontSize: 11 }}>{task.title}</strong>
                        <span style={{ color: "#607781", fontSize: 10 }}>{task.kind} · {state}</span>
                      </div>
                      <p style={{ margin: "5px 0", color: "#536c75", fontSize: 11, lineHeight: 1.5 }}>{task.objective}</p>
                      <p style={{ margin: "4px 0", color: "#536c75", fontSize: 10, lineHeight: 1.55 }}>{task.instructions}</p>
                      <span style={{ color: "#6a8088", fontSize: 10 }}>Exigences : {task.requirementIds.join(", ") || "—"} · Dépendances : {task.dependsOn.join(", ") || "aucune"}</span>
                      <span style={{ display: "block", marginTop: 4, color: "#6a8088", fontSize: 10 }}>Entrées : {task.inputs.join(", ") || "aucune"} · Sorties : {task.outputs.join(", ") || "—"}</span>
                      <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#536c75", fontSize: 10 }}>{task.acceptanceCriteria.map((criterion, index) => <li key={index}>{criterion}</li>)}</ul>
                      {task.externalSideEffect && <span style={{ display: "inline-block", marginTop: 5, color: "#9a5b1d", fontSize: 10, fontWeight: 700 }}>Effet externe : validation spécifique requise</span>}
                    </div>;
                  })}
                </div>
                {!!taskPlanView.taskPlan.openQuestions?.length && <p style={{ margin: 0, color: "#8a5b20", fontSize: 10 }}>Questions non résolues : {taskPlanView.taskPlan.openQuestions.join(" · ")}</p>}
                {!!taskPlanView.taskPlan.assumptions?.length && <p style={{ margin: 0, color: "#607781", fontSize: 10 }}>Hypothèses signalées : {taskPlanView.taskPlan.assumptions.join(" · ")}</p>}
              </div>}
              {taskPlanView?.job && taskPlanView.build?.result && <div style={{ marginTop: 10, padding: 12, border: "1px solid #d7e3e6", borderRadius: 9, background: "#fff", display: "grid", gap: 8 }}>
                <strong style={{ color: "#173642", fontSize: 12 }}>Vérification et remise des livrables</strong>
                <span style={{ color: "#536c75", fontSize: 11 }}>
                  Compilation : {taskPlanView.build.result} · Étape : {taskPlanView.build.stage ?? "—"} · Niveau : {taskPlanView.build.implementationLevel ?? "—"}
                </span>
                <span style={{ color: "#536c75", fontSize: 10 }}>
                  Graphe terminé : {taskPlanView.build.taskGraphComplete ? "oui" : "non"} · Effet externe en attente : {taskPlanView.build.awaitingHumanApproval ? "oui" : "non"}
                </span>
                {taskPlanView.job.status === "awaiting_approval" && taskPlanView.build.result === "passed" && (
                  <button type="button" disabled={!!planBusy}
                    onClick={() => void loadDeliveryReview(row)} style={secondary}>
                    {planBusy === "review:" + row.requestId ? "Chargement des preuves…" : "Consulter les preuves de fabrication"}
                  </button>
                )}
                {reviewLinks[row.requestId] && <div style={{ display: "grid", gap: 6, fontSize: 10 }}>
                  <a href={reviewLinks[row.requestId].applicationArchive} target="_blank" rel="noreferrer" style={{ color: "#176b58", fontWeight: 700 }}>Ouvrir l'archive du projet ↗</a>
                  <a href={reviewLinks[row.requestId].sourceManifest} target="_blank" rel="noreferrer" style={{ color: "#176b58" }}>Ouvrir le manifeste des sources ↗</a>
                  <a href={reviewLinks[row.requestId].verificationReport} target="_blank" rel="noreferrer" style={{ color: "#176b58" }}>Lire le rapport de vérification ↗</a>
                </div>}
                {taskPlanView.job.status === "awaiting_approval" && taskPlanView.build.result === "passed" &&
                  taskPlanView.build.taskGraphComplete && !taskPlanView.build.awaitingHumanApproval && (
                  <button type="button" disabled={!!planBusy}
                    onClick={() => void approveDelivery(row)} style={secondary}>
                    {planBusy === "delivery:" + row.requestId ? "Validation…" : "Approuver la livraison au client"}
                  </button>
                )}
                {taskPlanView.job.status === "ready" && <span style={{ color: "#176b58", fontSize: 11, fontWeight: 700 }}>Livrables approuvés · en attente de remise au client</span>}
                {taskPlanView.job.status === "delivered" && <span style={{ color: "#176b58", fontSize: 11, fontWeight: 700 }}>Livrables remis au client</span>}
                {taskPlanView.build.awaitingHumanApproval && <span style={{ color: "#9a5b1d", fontSize: 10 }}>Une tâche à effet externe attend encore une décision spécifique. La livraison reste bloquée.</span>}
              </div>}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, paddingTop: 14, borderTop: "1px solid #e5ebed" }}>
              <label style={field}>Mode de lancement
                <select value={mode} onChange={event => setModes(current => ({ ...current, [row.requestId]: event.target.value as "automatic" | "staff_required" }))} style={control}>
                  <option value="automatic">Automatique — priorité à l'automatisation</option>
                  <option value="staff_required">Personnel requis — déclenchement humain</option>
                </select>
              </label>
              <label style={field}>Budget d'exécution autorisé (FCFA)
                <input inputMode="numeric" type="number" min="1" value={limits[row.requestId] ?? (row.budgetLimitXof ? String(row.budgetLimitXof) : "")} onChange={event => setLimits(current => ({ ...current, [row.requestId]: event.target.value }))} placeholder="Ex. 5000" style={control} />
              </label>
            </div>

            <label style={{ display: "flex", alignItems: "flex-start", gap: 9, marginTop: 14, color: "#7b4b1b", fontSize: 11, lineHeight: 1.55 }}>
              <input type="checkbox" checked={approved} onChange={event => setConfirmBudget(current => ({ ...current, [row.requestId]: event.target.checked }))} style={{ marginTop: 2 }} />
              <span><strong>J'autorise explicitement l'exécution externe Vercel Sandbox</strong> dans la limite indiquée. Cette autorisation est enregistrée avec mon compte administrateur. Le montant est un budget de référence interne : il ne constitue ni un plafond technique garanti ni un compteur de facturation Vercel. Le coût réel peut varier selon l'utilisation.</span>
            </label>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 9, marginTop: 14 }}>
              <button type="button" disabled={busy === row.requestId} onClick={() => void configure(row)} style={primary}>
                {busy === row.requestId ? "Enregistrement…" : "Enregistrer le mode et les autorisations"}
              </button>
              {statusCanStaffTrigger && mode === "staff_required" && row.budgetApproved &&
                plan && planApprovals[row.requestId]?.client_scope &&
                planApprovals[row.requestId]?.admin_review &&
                planApprovals[row.requestId]?.execution_authorization && (
                <button type="button" disabled={busy === row.requestId || !!planBusy}
                  onClick={() => void configure(row, true)} style={secondary}>
                  {busy === row.requestId ? "Démarrage…" : "Démarrer la fabrication (validation humaine)"}
                </button>
              )}
            </div>
            {mode === "automatic" && <p style={{ margin: "12px 0 0", color: "#6a8088", fontSize: 11, lineHeight: 1.6 }}>Après vérification du paiement, du plan, des validations, du consentement et du budget, MerKora construit son découpage autonome puis transmet le travail au worker. Celui-ci revérifie les autorisations avant de démarrer la Sandbox. La livraison reste soumise à une revue humaine.</p>}
            {mode === "staff_required" && <p style={{ margin: "12px 0 0", color: "#6a8088", fontSize: 11, lineHeight: 1.6 }}>MerKora prépare son découpage autonome et l'affiche pour contrôle. Le lancement Sandbox attend le clic explicite du personnel autorisé, après validation du plan et du budget.</p>}
          </article>
        );
      })}
    </section>
  );
}

const panel = { background: "#fff", border: "1px solid #dce6e8", borderRadius: 14, padding: 20, boxShadow: "0 5px 18px rgba(20,53,65,.035)" };
const field = { display: "grid", gap: 7, color: "#315762", fontSize: 12, fontWeight: 700 as const };
const control = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #cddadd", borderRadius: 8, padding: 10, color: "#173b48", background: "#fff", font: "inherit" };
const primary = { border: 0, borderRadius: 9, padding: "11px 16px", background: "#176b58", color: "#fff", fontWeight: 700, cursor: "pointer" as const, fontSize: 12 };
const secondary = { border: 0, borderRadius: 9, padding: "11px 16px", background: "#173f57", color: "#fff", fontWeight: 700, cursor: "pointer" as const, fontSize: 12 };
