import Link from "next/link";
import { randomUUID } from "node:crypto";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { createIdpRequest } from "./actions";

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

export default async function IdpPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string; submissionKey?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const submissionKey = params.submissionKey && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.submissionKey)
    ? params.submissionKey
    : randomUUID();
  const context = await getAuthenticatedContext();
  const supabase = await getSupabaseServerClient();
  let schemaReady = false;
  if (context && supabase) {
    const { error } = await supabase.from("idp_requests").select("id").limit(1);
    schemaReady = !error;
  }

  return (
    <main className="mk2-space-page">
      <header className="mk2-space-header">
        <Link className="mk2-brand" href="/">
          <span className="mk2-brand-mark">M</span>
          <span><strong>MerKora GDJ</strong><small>IDP · ACCOMPAGNEMENT HUMAIN</small></span>
        </Link>
        <Link className="mk2-space-back" href="/">← Accueil MerKora GDJ</Link>
      </header>

      <section className="mk2-space-content">
        <span className="mk2-space-kicker">ESPACE D'ACCOMPAGNEMENT HUMAIN</span>
        <h1>MerKora GDJ <em>IDP</em></h1>
        <p className="mk2-space-lead">
          Explique ton besoin à une personne de l'équipe MerKora. Ta demande, les échanges
          avec le conseiller et les versions de ton dossier restent dans un parcours humain
          indépendant du diagnostic DRT.
        </p>

        {params.error && (
          <p className="mk2-space-alert" role="alert">
            {params.error === "unconfigured"
              ? "Le service IDP n'est pas encore configuré dans cet environnement."
              : params.error === "missing-fields"
                ? "Renseigne le titre et explique ton besoin avant d'envoyer la demande."
                : "La demande n'a pas pu être enregistrée. Réessaie dans un instant."}
          </p>
        )}

        {!context ? (
          <div className="mk2-space-empty">
            <span>◎</span>
            <h2>Connecte-toi pour ouvrir une demande IDP.</h2>
            <p>La connexion permet de retrouver ta demande et les échanges avec ton conseiller.</p>
            <Link className="mk2-space-back" href="/auth?next=%2Fidp">Se connecter ou créer un compte →</Link>
          </div>
        ) : !schemaReady ? (
          <div className="mk2-space-empty">
            <span>◎</span>
            <h2>L'espace IDP n'est pas encore activé.</h2>
            <p>Le service d'accompagnement humain sera disponible ici après vérification et activation de son espace de données. Tes autres parcours MerKora restent accessibles.</p>
          </div>
        ) : (
          <>
            <section className="mk2-space-panel">
              <h2>Nouvelle demande d'accompagnement</h2>
              <p>Présente ton activité, ton idée ou la difficulté que tu souhaites résoudre. Tu n'as pas besoin de connaître les termes techniques.</p>
              <form action={createIdpRequest} className="mk2-idp-form">
                <input type="hidden" name="submissionKey" value={submissionKey} />
                <label>
                  <span>Titre de la demande</span>
                  <input name="title" required maxLength={160} placeholder="Ex. : Organiser la gestion de mon centre de formation" />
                </label>
                <label>
                  <span>Explique ton besoin</span>
                  <textarea name="initialMessage" required maxLength={12000} rows={6} placeholder="Décris ton activité, ce que tu souhaites améliorer et les résultats attendus..." />
                </label>
                <button type="submit">Envoyer ma demande à MerKora</button>
              </form>
            </section>

            <section className="mk2-idp-requests">
              <div className="mk2-idp-section-heading">
                <div><span className="mk2-space-kicker">MON SUIVI</span><h2>Mes demandes IDP</h2></div>
                <span>{context.displayName ?? context.email ?? "Mon compte"}</span>
              </div>
              <IdpRequestsList userId={context.userId} statusLabels={STATUS_LABELS} />
            </section>
          </>
        )}

        <p className="mk2-space-note">
          IDP est un accompagnement humain. Il ne lance pas automatiquement DRT, ne transfère
          pas tes réponses DRT et ne déclenche aucune prestation payante sans proposition et accord.
        </p>
        <Link className="mk2-space-back" href="/">← Revenir aux trois parcours</Link>
      </section>
    </main>
  );
}

async function IdpRequestsList({
  userId,
  statusLabels,
}: {
  userId: string;
  statusLabels: Record<string, string>;
}) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return <p className="mk2-space-empty">Le service de données n'est pas configuré.</p>;

  const { data: requests, error } = await supabase
    .from("idp_requests")
    .select("id,title,status,created_at,last_activity_at")
    .eq("client_user_id", userId)
    .order("last_activity_at", { ascending: false });

  if (error) {
    return <p className="mk2-space-empty">L'espace IDP n'est pas encore activé dans cet environnement. Tes autres parcours restent indépendants.</p>;
  }
  if (!requests?.length) {
    return <p className="mk2-space-empty">Tu n'as pas encore de demande IDP. Tu peux en créer une ci-dessus.</p>;
  }

  return (
    <div className="mk2-idp-request-list">
      {requests.map((request) => (
        <article key={request.id} className="mk2-idp-request-card">
          <div>
            <h3>{request.title}</h3>
            <p>Dernière activité : {new Date(request.last_activity_at).toLocaleString("fr-FR")}</p>
          </div>
          <span className="mk2-idp-status">{statusLabels[request.status] ?? request.status}</span>
          <Link href={`/idp/${request.id}`}>Ouvrir le suivi →</Link>
        </article>
      ))}
    </div>
  );
}
