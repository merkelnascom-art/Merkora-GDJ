import Link from "next/link";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const statusLabels: Record<string, string> = {
  submitted: "Demande transmise",
  under_review: "En cours d'analyse",
  awaiting_client: "Une précision est attendue de ta part",
  accepted: "Demande acceptée",
  rejected: "Demande refusée",
  closed: "Demande clôturée",
};

export default async function IdpTrackingPage() {
  const supabase = await getSupabaseServerClient();
  const auth = supabase ? await supabase.auth.getUser() : null;
  const user = auth?.data.user;
  const { data: requests, error } = supabase && user
    ? await supabase.from("idp_requests").select("id,project_name,status,submitted_at,updated_at").eq("client_user_id", user.id).order("submitted_at", { ascending: false }).limit(50)
    : { data: null, error: null };
  const requestIds = (requests ?? []).map((item) => item.id);
  const { data: events } = supabase && requestIds.length
    ? await supabase.from("idp_request_events").select("request_id,event_type,previous_status,new_status,created_at").in("request_id", requestIds).order("created_at", { ascending: true })
    : { data: [] };

  return (
    <main className="mk2-space-page">
      <header className="mk2-space-header">
        <Link className="mk2-brand" href="/"><span className="mk2-brand-mark">M</span><span><strong>MerKora GDJ</strong><small>IDP · SUIVI DES DEMANDES</small></span></Link>
        <Link className="mk2-space-back" href="/idp">← Parcours IDP</Link>
      </header>
      <section className="mk2-space-content" style={{ maxWidth: 900 }}>
        <span className="mk2-space-kicker">ESPACE CLIENT · ACCOMPAGNEMENT HUMAIN</span>
        <h1>Suivi de tes <em>demandes IDP</em></h1>
        <p className="mk2-space-lead">Retrouve les demandes réellement transmises à l'équipe et consulte les changements de statut.</p>
        {!user ? (
          <section className="mk2-space-empty"><h2>Connexion nécessaire</h2><p>Connecte-toi pour consulter les demandes liées à ton compte.</p><Link className="mk2-space-back" href="/auth">Se connecter →</Link></section>
        ) : error ? (
          <section className="mk2-space-empty"><h2>Le suivi n'est pas encore activé</h2><p>Le registre IDP attend son activation dans l'environnement connecté. Tes brouillons locaux restent séparés de ce suivi.</p></section>
        ) : !requests?.length ? (
          <section className="mk2-space-empty"><h2>Aucune demande transmise</h2><p>Les demandes apparaîtront ici après confirmation de leur transmission à MerKora.</p><Link className="mk2-space-back" href="/idp">Présenter un projet →</Link></section>
        ) : (
          <div style={{ display: "grid", gap: 14, marginTop: 24 }}>
            {requests.map((request) => {
              const history = (events ?? []).filter((event) => event.request_id === request.id);
              return <article key={request.id} className="mk2-space-empty" style={{ textAlign: "left" }}>
                <span className="mk2-space-kicker">DEMANDE · {new Date(request.submitted_at).toLocaleDateString("fr-FR")}</span>
                <h2>{request.project_name}</h2>
                <p><strong>{statusLabels[request.status] ?? request.status}</strong></p>
                <p style={{ color: "#71858b", fontSize: 12 }}>Référence : {request.id}</p>
                <h3 style={{ fontSize: 14, marginTop: 20 }}>Historique</h3>
                {history.length ? <ol style={{ paddingLeft: 20, display: "grid", gap: 8 }}>
                  {history.map((event) => <li key={event.request_id + event.created_at} style={{ color: "#617981", fontSize: 12, lineHeight: 1.5 }}>
                    {event.event_type === "submitted" ? "Demande reçue par MerKora" : event.event_type === "status_changed" ? `Statut : ${statusLabels[event.previous_status ?? ""] ?? event.previous_status} → ${statusLabels[event.new_status ?? ""] ?? event.new_status}` : event.event_type === "assigned" ? "Un responsable a été affecté" : "Mise à jour administrative"}
                    <span style={{ display: "block", color: "#8a9a9f" }}>{new Date(event.created_at).toLocaleString("fr-FR")}</span>
                  </li>)}
                </ol> : <p style={{ color: "#71858b", fontSize: 12 }}>Aucun événement supplémentaire.</p>}
              </article>;
            })}
          </div>
        )}
      </section>
    </main>
  );
}
