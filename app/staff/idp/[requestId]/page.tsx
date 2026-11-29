import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import {
  canTransitionIdpStatus,
  type IdpRequestStatus,
} from "@/lib/merkora-core/idp-workflow";
import { requireMerkoraStaff } from "@/lib/supabase/staff-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { publishIdpDossierVersion, sendIdpStaffMessage, setIdpRequestStatus } from "../actions";

const STATUS_LABELS: Record<string, string> = {
  submitted: "Demande reçue",
  triage: "À examiner",
  assigned: "Affectée",
  in_progress: "En cours",
  waiting_client: "Attente client",
  ready_for_validation: "À valider",
  changes_requested: "Corrections demandées",
  validated: "Validée",
  quoted: "Devis préparé",
  closed: "Clôturée",
  cancelled: "Annulée",
};

const ALL_STATUSES: IdpRequestStatus[] = [
  "submitted", "triage", "assigned", "in_progress", "waiting_client",
  "ready_for_validation", "changes_requested", "validated", "quoted", "closed", "cancelled",
];

function formatPayload(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return <pre>{JSON.stringify(payload, null, 2)}</pre>;
  return Object.entries(payload as Record<string, unknown>).map(([key, value]) => (
    <section key={key} className="mk-idp-payload-section">
      <h4>{key.replaceAll("_", " ")}</h4>
      <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
    </section>
  ));
}

export default async function StaffIdpRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ requestId: string }>;
  searchParams?: Promise<{ error?: string; messageKey?: string; versionKey?: string }>;
}) {
  const { requestId } = await params;
  const query = searchParams ? await searchParams : {};
  const messageKey = query.messageKey && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(query.messageKey)
    ? query.messageKey
    : randomUUID();
  const versionKey = query.versionKey && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(query.versionKey)
    ? query.versionKey
    : randomUUID();
  const staff = await requireMerkoraStaff();
  const supabase = await getSupabaseServerClient();
  if (!supabase) notFound();

  const { data: request, error: requestError } = await supabase
    .from("idp_requests")
    .select("id,title,initial_description,status,client_user_id,assigned_to,current_dossier_version,created_at,last_activity_at")
    .eq("id", requestId)
    .maybeSingle();
  if (requestError || !request) notFound();

  const [messageResult, versionResult, validationResult, assignmentResult] = await Promise.all([
    supabase.from("idp_messages")
      .select("id,sender_role,visibility,body,created_at")
      .eq("request_id", requestId)
      .order("created_at", { ascending: true }),
    supabase.from("idp_dossier_versions")
      .select("id,version,payload,payload_digest,change_summary,created_at")
      .eq("request_id", requestId)
      .order("version", { ascending: false }),
    supabase.from("idp_validations")
      .select("id,dossier_version_id,decision,comment,created_at")
      .eq("request_id", requestId)
      .order("created_at", { ascending: false }),
    supabase.from("idp_assignments")
      .select("id,assigned_to,assigned_by,assignment_type,reason,created_at")
      .eq("request_id", requestId)
      .order("created_at", { ascending: false }),
  ]);

  const messages = (messageResult.data ?? []).filter((message, index) =>
    !(index === 0 && message.sender_role === "client" && message.body === request.initial_description)
  );
  const versions = versionResult.data ?? [];
  const validations = validationResult.data ?? [];
  const assignments = assignmentResult.data ?? [];
  const actor = { userId: staff.userId, role: staff.role };
  const requestAccess = { clientUserId: request.client_user_id, assignedTo: request.assigned_to };
  const nextStatuses = ALL_STATUSES.filter((status) =>
    status !== "ready_for_validation"
    && canTransitionIdpStatus(actor, requestAccess, request.status as IdpRequestStatus, status)
  );

  return (
    <main className="mk-staff-page">
      <header className="mk-staff-header">
        <div><p>MERKORA GDJ / ÉQUIPE IDP</p><h1>{request.title}</h1><span>Référence : {request.id}</span></div>
        <Link href="/staff/idp">← Mes demandes</Link>
      </header>

      {query.error && <p className="mk-staff-alert" role="alert">L'opération n'a pas pu être terminée. Vérifie les autorisations et réessaie.</p>}

      <section className="mk-staff-panel">
        <div className="mk-staff-request-meta">
          <span>Statut : {STATUS_LABELS[request.status] ?? request.status}</span>
          <span>Client : {request.client_user_id}</span>
          <span>Conseiller : {request.assigned_to ?? "Non affecté"}</span>
        </div>
        <h2>Besoin initial du client</h2>
        <p>{request.initial_description}</p>
      </section>

      <section className="mk-staff-panel">
        <h2>Historique des affectations</h2>
        {assignments.length === 0 ? <p>Aucune affectation enregistrée.</p> : assignments.map((assignment) => (
          <article key={assignment.id} className="mk-staff-history-row">
            <strong>{assignment.assignment_type === "assigned" ? "Affectation" : "Réaffectation"}</strong>
            <span>{assignment.assigned_to}</span>
            <p>{assignment.reason}</p>
            <time>{new Date(assignment.created_at).toLocaleString("fr-FR")}</time>
          </article>
        ))}
      </section>

      {nextStatuses.length > 0 && (
        <section className="mk-staff-panel">
          <h2>Faire évoluer le statut</h2>
          <form action={setIdpRequestStatus} className="mk-idp-form">
            <input type="hidden" name="requestId" value={request.id} />
            <label><span>Nouveau statut</span>
              <select name="status" required defaultValue="">
                <option value="" disabled>Choisir un statut</option>
                {nextStatuses.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
              </select>
            </label>
            <label><span>Motif obligatoire</span><input name="reason" required maxLength={1000} placeholder="Explique pourquoi le statut évolue..." /></label>
            <button type="submit">Enregistrer le statut</button>
          </form>
        </section>
      )}

      <section className="mk-staff-panel">
        <h2>Conversation et notes internes</h2>
        <div className="mk-staff-message-list">
          {messages.map((message) => (
            <article key={message.id} className={message.visibility === "internal" ? "mk-staff-message is-internal" : "mk-staff-message"}>
              <div><strong>{message.sender_role === "client" ? "Client" : message.sender_role === "admin" || message.sender_role === "superadmin" ? "Administration" : "Conseiller"}</strong><span>{message.visibility === "internal" ? "NOTE INTERNE" : "VISIBLE CLIENT"}</span><time>{new Date(message.created_at).toLocaleString("fr-FR")}</time></div>
              <p>{message.body}</p>
            </article>
          ))}
        </div>
        {request.status !== "closed" && request.status !== "cancelled" && <form action={sendIdpStaffMessage} className="mk-idp-form">
          <input type="hidden" name="messageKey" value={messageKey} />
          <input type="hidden" name="requestId" value={request.id} />
          <label><span>Message</span><textarea name="body" rows={4} required maxLength={10000} placeholder="Écris une réponse ou une note de travail..." /></label>
          <label><span>Visibilité</span><select name="visibility" defaultValue="client"><option value="client">Visible par le client</option><option value="internal">Note interne à l'équipe</option></select></label>
          <button type="submit">Enregistrer le message</button>
        </form>}
      </section>

      {(request.status === "in_progress" || request.status === "changes_requested") && (
        <section className="mk-staff-panel">
          <h2>Préparer une nouvelle version du dossier</h2>
          <p>Chaque publication crée une version immuable. Le client recevra cette version pour validation.</p>
          <form action={publishIdpDossierVersion} className="mk-idp-form">
            <input type="hidden" name="versionKey" value={versionKey} />
            <input type="hidden" name="requestId" value={request.id} />
            <label><span>Résumé du projet</span><textarea name="projectSummary" rows={3} required maxLength={5000} placeholder="Présente la solution et le besoin compris..." /></label>
            <label><span>Objectifs</span><textarea name="objectives" rows={3} maxLength={5000} /></label>
            <label><span>Fonctionnement et parcours</span><textarea name="workflows" rows={4} maxLength={8000} /></label>
            <label><span>Fonctionnalités et modules</span><textarea name="features" rows={4} maxLength={8000} /></label>
            <label><span>Rôles et permissions</span><textarea name="rolesAndPermissions" rows={3} maxLength={5000} /></label>
            <label><span>Données et intégrations</span><textarea name="dataAndIntegrations" rows={3} maxLength={5000} /></label>
            <label><span>Contraintes et sécurité</span><textarea name="constraintsAndSecurity" rows={3} maxLength={5000} /></label>
            <label><span>Questions restantes</span><textarea name="openQuestions" rows={3} maxLength={5000} /></label>
            <label><span>Résumé des changements de cette version</span><textarea name="changeSummary" rows={2} required maxLength={2000} /></label>
            <button type="submit">Publier la version pour validation</button>
          </form>
        </section>
      )}

      <section className="mk-staff-panel">
        <h2>Versions du dossier et validations</h2>
        {versions.length === 0 ? <p>Aucune version publiée.</p> : versions.map((version) => {
          const validation = validations.find((item) => item.dossier_version_id === version.id);
          return (
            <article key={version.id} className="mk-staff-version">
              <h3>Version {version.version}</h3>
              <p>{version.change_summary}</p>
              <p>Empreinte : {version.payload_digest}</p>
              <div className="mk-idp-payload">{formatPayload(version.payload)}</div>
              {validation && <p>Décision client : {validation.decision} · {validation.comment ?? "Sans commentaire"}</p>}
            </article>
          );
        })}
      </section>
    </main>
  );
}
