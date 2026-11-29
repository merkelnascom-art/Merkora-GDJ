import Link from "next/link";
import { requireMerkoraStaff } from "@/lib/supabase/staff-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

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

export default async function StaffIdpPage() {
  const staff = await requireMerkoraStaff();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return <main className="mk-staff-page"><h1>Mes demandes IDP</h1><p>Supabase n'est pas configuré.</p></main>;

  const { data: requests, error } = await supabase
    .from("idp_requests")
    .select("id,title,status,client_user_id,last_activity_at")
    .eq("assigned_to", staff.userId)
    .order("last_activity_at", { ascending: false });

  return (
    <main className="mk-staff-page">
      <header className="mk-staff-header">
        <div><p>MERKORA GDJ / ÉQUIPE</p><h1>Mes demandes IDP</h1><span>{staff.displayName ?? staff.email ?? "Conseiller"}</span></div>
        {staff.role === "admin" || staff.role === "superadmin"
          ? <Link href="/admin/idp">← File administrative</Link>
          : <Link href="/">← Accueil MerKora</Link>}
      </header>
      {error ? (
        <section className="mk-staff-panel"><h2>Le schéma IDP n'est pas encore actif</h2><p>Les demandes et affectations seront visibles ici après vérification de la migration IDP dans un environnement isolé.</p></section>
      ) : !requests?.length ? (
        <section className="mk-staff-panel"><h2>Aucune demande affectée</h2><p>Les demandes attribuées à ton compte apparaîtront ici.</p></section>
      ) : (
        <section className="mk-staff-panel">
          <h2>Demandes qui me sont affectées</h2>
          <div className="mk-staff-idp-list">
            {requests.map((request) => (
              <article key={request.id} className="mk-staff-idp-card">
                <div><h3>{request.title}</h3><p>Client : {request.client_user_id}</p><p>Dernière activité : {new Date(request.last_activity_at).toLocaleString("fr-FR")}</p></div>
                <span>{STATUS_LABELS[request.status] ?? request.status}</span>
                <Link href={`/staff/idp/${request.id}`}>Ouvrir la demande →</Link>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
