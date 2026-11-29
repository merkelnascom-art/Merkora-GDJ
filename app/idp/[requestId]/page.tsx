import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sendIdpClientMessage, validateIdpDossier } from "../actions";

const STATUS_LABELS: Record<string, string> = {
  submitted: "Demande reçue",
  triage: "En cours d'examen",
  assigned: "Conseiller affecté",
  in_progress: "Accompagnement en cours",
  waiting_client: "Votre réponse est attendue",
  ready_for_validation: "Dossier à valider",
  changes_requested: "Modifications demandées",
  validated: "Dossier validé",
  quoted: "Devis préparé",
  closed: "Demande clôturée",
  cancelled: "Demande annulée",
};

function formatPayload(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return <pre>{JSON.stringify(payload, null, 2)}</pre>;
  }
  return Object.entries(payload as Record<string, unknown>).map(([key, value]) => (
    <section key={key} className="mk2-idp-payload-section">
      <h4>{key.replaceAll("_", " ")}</h4>
      <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
    </section>
  ));
}

export default async function IdpRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ requestId: string }>;
  searchParams?: Promise<{ error?: string; messageKey?: string }>;
}) {
  const { requestId } = await params;
  const query = searchParams ? await searchParams : {};
  const messageKey = query.messageKey && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(query.messageKey)
    ? query.messageKey
    : randomUUID();
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth?next=%2Fidp");

  const supabase = await getSupabaseServerClient();
  if (!supabase) notFound();

  const { data: request, error: requestError } = await supabase
    .from("idp_requests")
    .select("id,title,initial_description,status,created_at,last_activity_at,current_dossier_version")
    .eq("id", requestId)
    .maybeSingle();

  if (requestError || !request) notFound();

  const [messageResult, versionResult, validationResult] = await Promise.all([
    supabase.from("idp_messages")
      .select("id,sender_role,body,created_at")
      .eq("request_id", requestId)
      .eq("visibility", "client")
      .order("created_at", { ascending: true }),
    supabase.from("idp_dossier_versions")
      .select("id,version,payload,payload_digest,change_summary,created_at")
      .eq("request_id", requestId)
      .eq("client_visible", true)
      .order("version", { ascending: false }),
    supabase.from("idp_validations")
      .select("id,dossier_version_id,decision,comment,created_at")
      .eq("request_id", requestId)
      .order("created_at", { ascending: false }),
  ]);

  const messages = (messageResult.data ?? []).filter((message, index) =>
    !(index === 0 && message.sender_role === "client" && message.body === request.initial_description)
  );
  const versions = versionResult.data ?? [];
  const validations = validationResult.data ?? [];

  return (
    <main className="mk2-space-page">
      <header className="mk2-space-header">
        <Link className="mk2-brand" href="/"><span className="mk2-brand-mark">M</span><span><strong>MerKora GDJ</strong><small>IDP · SUIVI DE DEMANDE</small></span></Link>
        <Link className="mk2-space-back" href="/idp">← Mes demandes IDP</Link>
      </header>

      <section className="mk2-space-content">
        <span className="mk2-space-kicker">ACCOMPAGNEMENT HUMAIN</span>
        <h1>{request.title}</h1>
        <p className="mk2-idp-status-large">{STATUS_LABELS[request.status] ?? request.status}</p>
        {query.error && <p className="mk2-space-alert" role="alert">L'opération n'a pas pu être terminée. Vérifie le dossier et réessaie.</p>}

        <section className="mk2-space-panel">
          <h2>Ta demande initiale</h2>
          <p className="mk2-idp-message-body">{request.initial_description}</p>
          <p className="mk2-space-note">Créée le {new Date(request.created_at).toLocaleString("fr-FR")}</p>
        </section>

        <section className="mk2-space-panel">
          <h2>Conversation avec MerKora</h2>
          <div className="mk2-idp-message-list">
            {messages.length === 0 ? <p>Aucun message pour le moment.</p> : messages.map((message) => (
              <article key={message.id} className="mk2-idp-message">
                <div><strong>{message.sender_role === "client" ? "Toi" : message.sender_role === "admin" || message.sender_role === "superadmin" ? "Équipe MerKora" : "Ton conseiller"}</strong><time>{new Date(message.created_at).toLocaleString("fr-FR")}</time></div>
                <p>{message.body}</p>
              </article>
            ))}
          </div>
          {request.status !== "closed" && request.status !== "cancelled" && (
            <form action={sendIdpClientMessage} className="mk2-idp-form">
              <input type="hidden" name="messageKey" value={messageKey} />
              <input type="hidden" name="requestId" value={request.id} />
              <label><span>Répondre à ton conseiller</span><textarea name="body" rows={4} maxLength={10000} required placeholder="Écris ton message..." /></label>
              <button type="submit">Envoyer le message</button>
            </form>
          )}
        </section>

        <section className="mk2-space-panel">
          <h2>Dossier et versions</h2>
          {versions.length === 0 ? <p>Le conseiller n'a pas encore publié de version à examiner.</p> : versions.map((version) => {
            const validation = validations.find((item) => item.dossier_version_id === version.id);
            return (
              <article key={version.id} className="mk2-idp-version">
                <header><div><strong>Version {version.version}</strong><p>{version.change_summary}</p></div><time>{new Date(version.created_at).toLocaleString("fr-FR")}</time></header>
                <div className="mk2-idp-payload">{formatPayload(version.payload)}</div>
                <p className="mk2-space-note">Empreinte du dossier : {version.payload_digest}</p>
                {validation ? (
                  <p className="mk2-idp-status">Décision enregistrée : {validation.decision === "approved" ? "Validée" : validation.decision === "changes_requested" ? "Modifications demandées" : "Validation reportée"}</p>
                ) : request.status === "ready_for_validation" && version.version === request.current_dossier_version ? (
                  <form action={validateIdpDossier} className="mk2-idp-form">
                    <input type="hidden" name="requestId" value={request.id} />
                    <input type="hidden" name="versionId" value={version.id} />
                    <label><span>Commentaire facultatif</span><textarea name="comment" rows={3} maxLength={2000} placeholder="Précise ton avis ou les éléments à corriger..." /></label>
                    <div className="mk2-idp-actions">
                      <button name="decision" value="approved" type="submit">Valider cette version</button>
                      <button name="decision" value="changes_requested" type="submit">Demander des modifications</button>
                      <button name="decision" value="deferred" type="submit">Reporter ma décision</button>
                    </div>
                  </form>
                ) : null}
              </article>
            );
          })}
        </section>

        <p className="mk2-space-note">Les notes internes de l'équipe ne sont pas affichées dans cet espace. Seuls les messages destinés au client et les versions publiées pour validation sont visibles ici.</p>
      </section>
    </main>
  );
}
