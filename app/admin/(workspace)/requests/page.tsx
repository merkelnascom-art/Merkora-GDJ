import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import Link from "next/link";
import type { CSSProperties } from "react";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { updateIdpRequest } from "./actions";

const labels: Record<string, string> = {
  submitted: "Nouvelle demande",
  under_review: "En analyse",
  awaiting_client: "En attente du client",
  accepted: "Acceptée",
  rejected: "Refusée",
  closed: "Clôturée",
};

export default async function AdminRequestsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireMerkoraAdmin();
  const params = await searchParams;
  const supabase = await getSupabaseServerClient();
  const { data, error } = supabase
    ? await supabase.from("idp_requests").select("id,client_user_id,dossier_id,project_name,activity,difficulty,objective,support,additional_notes,status,assigned_admin,admin_notes,submitted_at,updated_at").order("submitted_at", { ascending: false }).limit(100)
    : { data: null, error: { message: "Connexion Supabase indisponible." } };

  return (
    <main style={{ minHeight: "100vh", background: "#f3f6f8", color: "#173b48", padding: "28px clamp(16px, 4vw, 48px)" }}>
      <AdminWorkspaceNav active="/admin/requests" />
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <Link href="/admin" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Retour au tableau de bord</Link>
        <header style={{ margin: "22px 0 24px" }}>
          <p style={{ color: "#258267", fontSize: 10, fontWeight: 800, letterSpacing: "1.5px" }}>ESPACE ADMINISTRATEUR · IDP</p>
          <h1 style={{ margin: "6px 0", fontSize: 30 }}>Demandes clients</h1>
          <p style={{ color: "#647b83", lineHeight: 1.6 }}>Examine les demandes transmises par le parcours IDP, organise leur traitement et conserve une trace des changements.</p>
        </header>

        {params.saved && <p role="status" style={notice}>Les modifications ont été enregistrées.</p>}
        {params.error && <p role="alert" style={warning}>Une erreur est survenue. Vérifie le schéma IDP et les informations saisies.</p>}

        {error ? (
          <section style={panel}>
            <h2 style={{ marginTop: 0 }}>Le registre des demandes n'est pas encore disponible.</h2>
            <p style={{ lineHeight: 1.7 }}>Le schéma IDP doit être appliqué et vérifié dans un environnement Supabase isolé avant l'activation de ce module. Aucune demande n'est créée artificiellement.</p>
            <p style={{ color: "#71858b", fontSize: 12 }}>Détail technique : {error.message}</p>
          </section>
        ) : !data?.length ? (
          <section style={panel}><h2 style={{ marginTop: 0 }}>Aucune demande transmise</h2><p style={{ color: "#647b83" }}>Les nouvelles demandes IDP apparaîtront ici après leur transmission effective par un client.</p></section>
        ) : (
          <div style={{ display: "grid", gap: 16 }}>
            {data.map((item) => (
              <article key={item.id} style={panel}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <span style={{ color: "#258267", fontSize: 10, fontWeight: 800, letterSpacing: "1px" }}>DEMANDE IDP · {new Date(item.submitted_at).toLocaleString("fr-FR")}</span>
                    <h2 style={{ margin: "8px 0", fontSize: 21 }}>{item.project_name}</h2>
                    <p style={{ margin: 0, color: "#6b8087", fontSize: 12 }}>Référence : {item.id} · Client : {item.client_user_id}</p>
                  </div>
                  <span style={{ alignSelf: "start", padding: "7px 10px", borderRadius: 99, background: "#e8f3ef", color: "#176b58", fontSize: 11, fontWeight: 800 }}>{labels[item.status] ?? item.status}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14, marginTop: 20 }}>
                  <Info title="Activité / contexte" value={item.activity} />
                  <Info title="Difficulté rencontrée" value={item.difficulty} />
                  <Info title="Résultat souhaité" value={item.objective || "Non précisé"} />
                  <Info title="Accompagnement demandé" value={(item.support ?? []).join(" · ") || "À préciser"} />
                  <Info title="Autres précisions" value={item.additional_notes || "Aucune"} />
                </div>
                <form action={updateIdpRequest} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginTop: 20, paddingTop: 18, borderTop: "1px solid #e2e9eb" }}>
                  <input type="hidden" name="id" value={item.id} />
                  <label style={field}>Statut
                    <select name="status" defaultValue={item.status} style={control}>
                      {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label style={{ ...field, display: "flex", alignItems: "center", gap: 9, paddingTop: 25 }}>
                    <input type="checkbox" name="assign_to_me" defaultChecked={false} />
                    M'affecter cette demande
                    <small style={{ color: "#71858b", fontWeight: 400 }}>Affectation à ton compte administrateur vérifié.</small>
                  </label>
                  <label style={{ ...field, gridColumn: "1 / -1" }}>Note interne / prochaine action
                    <textarea name="admin_notes" defaultValue={item.admin_notes ?? ""} rows={3} maxLength={5000} style={control} placeholder="Consigne interne, question à poser, étape à organiser…" />
                  </label>
                  <button type="submit" style={{ justifySelf: "start", border: 0, borderRadius: 9, padding: "11px 16px", background: "#176b58", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Enregistrer le suivi</button>
                </form>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function Info({ title, value }: { title: string; value: string }) {
  return <div><h3 style={{ margin: "0 0 6px", color: "#315762", fontSize: 12 }}>{title}</h3><p style={{ margin: 0, color: "#627980", fontSize: 13, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{value}</p></div>;
}

const panel: CSSProperties = { background: "#fff", border: "1px solid #dce6e8", borderRadius: 14, padding: 20, boxShadow: "0 5px 18px rgba(20,53,65,.035)" };
const field: CSSProperties = { display: "grid", gap: 7, color: "#315762", fontSize: 12, fontWeight: 700 };
const control: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #cddadd", borderRadius: 8, padding: 10, color: "#173b48", background: "#fff", font: "inherit" };
const notice: CSSProperties = { background: "#eaf6f0", color: "#176b50", padding: 12, borderRadius: 9 };
const warning: CSSProperties = { background: "#fff3e8", color: "#8a4b16", padding: 12, borderRadius: 9 };
