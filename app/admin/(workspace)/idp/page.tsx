import Link from "next/link";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { assignIdpRequest } from "./actions";

type IdpStaffMember = { user_id: string; display_name: string; role: string };

const STATUS_LABELS: Record<string, string> = {
  submitted: "Reçue",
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

export default async function AdminIdpPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; status?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const admin = await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();

  if (!supabase) {
    return <main className="mk-admin-page"><h1>Demandes IDP</h1><p>Supabase n'est pas configuré.</p></main>;
  }

  const [requestResult, staffResult] = await Promise.all([
    supabase.from("idp_requests")
      .select("id,title,status,client_user_id,assigned_to,created_at,last_activity_at")
      .order("last_activity_at", { ascending: false }),
    supabase.rpc("idp_list_staff"),
  ]);

  const unavailable = Boolean(requestResult.error || staffResult.error);
  const requests = requestResult.data ?? [];
  const staff = (staffResult.data ?? []) as IdpStaffMember[];
  const staffById = new Map(staff.map((member) => [member.user_id, member.display_name]));

  return (
    <main className="mk-admin-page">
      <header className="mk-admin-page-header">
        <div><p>MERKORA GDJ / ADMINISTRATION</p><h1>Demandes IDP</h1><span>File d'accompagnement humain · Session : {admin.email}</span></div>
        <Link href="/admin">← Tableau de bord</Link>
      </header>

      {params.status === "assigned" && <p className="mk-admin-alert" role="status">Affectation enregistrée.</p>}
      {params.error && <p className="mk-admin-alert" role="alert">L'opération n'a pas pu être terminée. Vérifie la demande et réessaie.</p>}

      {unavailable ? (
        <section className="mk-admin-panel">
          <h2>Le schéma IDP n'est pas encore actif</h2>
          <p>La migration IDP est préparée dans le dépôt mais n'a pas encore été appliquée à cette base. Aucune demande ne sera créée ou modifiée tant que le schéma n'aura pas été vérifié dans un environnement isolé.</p>
        </section>
      ) : (
        <>
          <section className="mk-admin-panel">
            <div className="mk-admin-panel-heading"><div><h2>File des demandes</h2><p>{requests.length} demande(s) visibles</p></div><Link href="/staff/idp">Ouvrir mon espace conseiller →</Link></div>
            {requests.length === 0 ? <p>Aucune demande IDP pour le moment.</p> : (
              <div className="mk-idp-admin-list">
                {requests.map((request) => (
                  <article key={request.id} className="mk-idp-admin-card">
                    <div className="mk-idp-admin-card-head">
                      <div><h3>{request.title}</h3><p>Référence : {request.id}</p><p>Client : {request.client_user_id}</p></div>
                      <span>{STATUS_LABELS[request.status] ?? request.status}</span>
                    </div>
                    <p>Dernière activité : {new Date(request.last_activity_at).toLocaleString("fr-FR")}</p>
                    <p>Conseiller actuel : {request.assigned_to ? staffById.get(request.assigned_to) ?? request.assigned_to : "Aucun conseiller affecté"}</p>
                    {request.status !== "closed" && request.status !== "cancelled" && <form action={assignIdpRequest} className="mk-idp-assign-form">
                      <input type="hidden" name="requestId" value={request.id} />
                      <label><span>Attribuer à</span>
                        <select name="assignedTo" required defaultValue={request.assigned_to ?? ""}>
                          <option value="" disabled>Choisir un membre de l'équipe</option>
                          {staff.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name} · {member.role}</option>)}
                        </select>
                      </label>
                      <label><span>Motif de l'affectation</span><input name="reason" required maxLength={1000} placeholder="Ex. : Compétences adaptées au domaine du projet" /></label>
                      <button type="submit">Enregistrer l'affectation</button>
                    </form>}
                    <Link href={`/staff/idp/${request.id}`}>Ouvrir le dossier et la conversation →</Link>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
