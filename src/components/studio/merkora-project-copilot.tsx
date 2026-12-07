"use client";

import { useState } from "react";

type CopilotMessage = { role: "user" | "assistant"; content: string };
type CollaborationStatus = { primary?: string; reviewer?: string; reviewerStatus?: "completed" | "unavailable" | "skipped" };

interface MerkoraProjectCopilotProps {
  projectId: string;
  projectTitle: string;
}

const toolLabels: Record<string, string> = {
  read_project_dossier: "Dossier consulté",
  get_next_diagnostic_question: "Diagnostic vérifié",
  get_next_product_definition_question: "Définition produit vérifiée",
  build_visual_model: "Maquette structurée",
  preview_project_quote: "Aperçu PCTD calculé",
  check_factory_readiness: "Préparation Fabrique vérifiée",
  classify_catalogue_change: "Modification catalogue classée",
};

export function MerkoraProjectCopilot({ projectId, projectTitle }: MerkoraProjectCopilotProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastTools, setLastTools] = useState<string[]>([]);
  const [collaboration, setCollaboration] = useState<CollaborationStatus | null>(null);

  async function sendMessage() {
    const content = draft.trim();
    if (!content || loading) return;
    const nextMessages = [...messages, { role: "user" as const, content }];
    setMessages(nextMessages);
    setDraft("");
    setError("");
    setLastTools([]);
    setCollaboration(null);
    setLoading(true);
    try {
      const response = await fetch("/api/merkora-ai/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "project_copilot",
          projectId,
          messages: nextMessages,
        }),
      });
      const payload = await response.json() as {
        answer?: unknown;
        error?: unknown;
        toolCalls?: unknown;
        collaboration?: CollaborationStatus;
      };
      if (!response.ok || typeof payload.answer !== "string" || !payload.answer.trim()) {
        throw new Error(typeof payload.error === "string"
          ? payload.error
          : response.status === 401
            ? "Connecte-toi à ton compte pour ouvrir le dossier avec le copilote."
            : "Le copilote ne peut pas répondre pour le moment.");
      }
      setMessages([...nextMessages, { role: "assistant", content: payload.answer }]);
      setCollaboration(payload.collaboration ?? null);
      setLastTools(Array.isArray(payload.toolCalls)
        ? payload.toolCalls.filter((item): item is string => typeof item === "string" && item in toolLabels)
        : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Connexion momentanément indisponible.");
      setMessages(messages);
      setDraft(content);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mk-project-copilot" aria-label="Copilote IA du projet">
      <button
        type="button"
        className="mk-project-copilot-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          <strong>Copilote MerKora AI</strong>
          <small>Travailler avec le dossier « {projectTitle} »</small>
        </span>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>

      {open && (
        <div className="mk-project-copilot-panel">
          <div className="mk-project-copilot-intro">
            Le copilote peut lire les éléments enregistrés, vérifier le diagnostic, préparer la maquette et consulter le PCTD.
            Lorsque tu envoies un message, les éléments utiles de ce dossier et ta question sont transmis au fournisseur IA configuré pour produire la réponse. Le copilote ne modifie pas le dossier, ne transmet pas de demande à l’équipe, ne publie pas de devis et ne lance aucune fabrication.
          </div>

          <div className="mk-project-copilot-messages" aria-live="polite">
            {messages.length === 0 ? (
              <p className="mk-project-copilot-empty">Pose une question sur ce dossier, ses choix, ses fonctions, les modifications possibles ou le PCTD.</p>
            ) : messages.map((message, index) => (
              <article className={message.role === "user" ? "mk-copilot-message is-user" : "mk-copilot-message"} key={String(index) + "-" + message.role}>
                <span>{message.role === "user" ? "Toi" : "MerKora AI"}</span>
                <p>{message.content}</p>
              </article>
            ))}
            {loading && <p className="mk-project-copilot-loading">MerKora AI consulte le dossier…</p>}
          </div>

          {collaboration && (
            <div className="mk-project-copilot-tools" aria-label="Collaboration des moteurs IA">
              <span>Analyse principale : {collaboration.primary || "moteur MerKora"}</span>
              {collaboration.reviewerStatus === "completed"
                ? <span>Seconde lecture : {collaboration.reviewer || "second moteur"} · terminée</span>
                : collaboration.reviewerStatus === "unavailable"
                  ? <span>Seconde lecture indisponible · réponse principale conservée</span>
                  : <span>Seconde lecture non requise pour cette étape</span>}
            </div>
          )}

          {lastTools.length > 0 && (
            <div className="mk-project-copilot-tools" aria-label="Outils utilisés">
              {lastTools.map((name) => <span key={name}>{toolLabels[name]}</span>)}
            </div>
          )}

          {error && <p className="mk-project-copilot-error" role="alert">{error}</p>}

          <form
            className="mk-project-copilot-form"
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage();
            }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ex. : Vérifie si le dossier est prêt pour la maquette…"
              rows={3}
              maxLength={3000}
              disabled={loading}
            />
            <button type="submit" disabled={loading || !draft.trim()}>
              {loading ? "Analyse…" : "Envoyer au copilote"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
