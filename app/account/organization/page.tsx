import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Membership = {
  id: string;
  organization_id: string;
  role: string;
  status: string;
  permissions: string[];
};
type Organization = {
  id: string;
  name: string;
  status: string;
  subscription_plan: string;
  included_seat_limit: number;
  additional_seats: number;
};

const roleNames: Record<string, string> = {
  owner: "Propriétaire principal",
  admin: "Administrateur",
  department_manager: "Responsable de département",
  project_manager: "Responsable de projet",
  collaborator: "Collaborateur",
  auditor: "Auditeur",
  external_partner: "Partenaire externe",
};

export default async function ClientOrganizationPage() {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");
  const supabase = await getSupabaseServerClient();

  let memberships: Membership[] = [];
  let organizations: Organization[] = [];
  let departments: Array<{ id: string; organization_id: string; name: string; status: string }> = [];
  let workspaces: Array<{ id: string; organization_id: string; name: string; department_id: string | null; status: string }> = [];
  let loadError = "";

  if (!supabase) {
    loadError = "La connexion à l'espace cloud n'est pas disponible.";
  } else {
    const memberResult = await supabase.from("organization_memberships")
      .select("id,organization_id,role,status,permissions")
      .eq("user_id", context.userId)
      .neq("status", "revoked");
    if (memberResult.error) {
      loadError = memberResult.error.message;
    } else {
      memberships = (memberResult.data ?? []) as Membership[];
      const organizationIds = memberships.map((membership) => membership.organization_id);
      if (organizationIds.length) {
        const [orgResult, deptResult, workspaceResult] = await Promise.all([
          supabase.from("organizations").select("id,name,status,subscription_plan,included_seat_limit,additional_seats").in("id", organizationIds),
          supabase.from("organization_departments").select("id,organization_id,name,status").in("organization_id", organizationIds),
          supabase.from("organization_workspaces").select("id,organization_id,name,department_id,status").in("organization_id", organizationIds),
        ]);
        if (orgResult.error) loadError = orgResult.error.message;
        else organizations = (orgResult.data ?? []) as Organization[];
        if (!deptResult.error) departments = deptResult.data ?? [];
        if (!workspaceResult.error) workspaces = workspaceResult.data ?? [];
      }
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f5faff", color: "#173b53", padding: "28px clamp(16px,4vw,42px)", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <nav style={{ display: "flex", flexWrap: "wrap", gap: 9, marginBottom: 24 }}>
          <Link href="/account" style={{ color: "#168bc5", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>← Espace client</Link>
          <Link href="/subscriptions" style={{ color: "#168bc5", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>Voir les abonnements</Link>
        </nav>
        <header style={{ padding: "28px clamp(18px,4vw,36px)", border: "1px solid #c8e8f8", borderRadius: 18, background: "linear-gradient(115deg,#e4f5ff,#effbf4)" }}>
          <span style={{ color: "#2588b5", fontSize: 10, fontWeight: 850, letterSpacing: 1.5 }}>MERKORA GDJ · ESPACE ORGANISATION</span>
          <h1 style={{ margin: "10px 0", fontSize: "clamp(26px,4vw,38px)" }}>Ton organisation, ses équipes et ses espaces.</h1>
          <p style={{ maxWidth: 760, margin: 0, color: "#5f7d91", fontSize: 13, lineHeight: 1.75 }}>Un environnement de travail structuré autour des propriétaires, administrateurs, départements, collaborateurs et projets. Les informations affichées respectent les permissions de ton compte.</p>
        </header>

        {loadError && <p role="alert" style={{ marginTop: 18, padding: 14, borderRadius: 10, background: "#fff0ed", color: "#9e382b", fontSize: 12 }}>Lecture de l'organisation impossible : {loadError}</p>}

        {!loadError && organizations.length === 0 && (
          <section style={{ marginTop: 20, padding: 24, border: "1px solid #dceaf1", borderRadius: 15, background: "#fff" }}>
            <h2 style={{ marginTop: 0 }}>Aucun espace Organisation associé à ce compte</h2>
            <p style={{ color: "#6c8292", fontSize: 13, lineHeight: 1.7 }}>Cet espace apparaîtra dès qu'une organisation t'aura ajouté comme membre ou qu'un espace aura été créé pour ton compte. L'abonnement Organisation comprend 10 projets actifs, 5 prototypes par projet, des départements et espaces extensibles, ainsi qu'une gouvernance multi-entités.</p>
            <Link href="/subscriptions" style={{ display: "inline-block", marginTop: 8, padding: "11px 15px", borderRadius: 9, background: "#168bc5", color: "#fff", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>Consulter l'offre Organisation →</Link>
          </section>
        )}

        <div style={{ display: "grid", gap: 16, marginTop: 20 }}>
          {organizations.map((organization) => {
            const membership = memberships.find((entry) => entry.organization_id === organization.id);
            const orgDepartments = departments.filter((entry) => entry.organization_id === organization.id && entry.status === "active");
            const orgWorkspaces = workspaces.filter((entry) => entry.organization_id === organization.id && entry.status === "active");
            return (
              <section key={organization.id} style={{ padding: 22, border: "1px solid #dceaf1", borderRadius: 15, background: "#fff" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
                  <div><span style={{ color: "#2588b5", fontSize: 9, fontWeight: 850, letterSpacing: 1.2 }}>ORGANISATION</span><h2 style={{ margin: "6px 0", fontSize: 22 }}>{organization.name}</h2><span style={{ color: "#6c8292", fontSize: 11 }}>{roleNames[membership?.role ?? ""] ?? membership?.role} · {membership?.status === "active" ? "Accès actif" : "Accès suspendu"}</span></div>
                  <span style={{ alignSelf: "start", padding: "7px 10px", borderRadius: 30, background: organization.status === "active" ? "#e6f7ee" : "#fff4e5", color: organization.status === "active" ? "#267d58" : "#9b6a23", fontSize: 10, fontWeight: 800 }}>{organization.status === "active" ? "ACTIVE" : organization.status.toUpperCase()}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10, marginTop: 18 }}>
                  {[
                    ["Offre", organization.subscription_plan.toUpperCase()],
                    ["Places collaborateurs", String(organization.included_seat_limit + organization.additional_seats)],
                    ["Départements actifs", String(orgDepartments.length)],
                    ["Espaces actifs", String(orgWorkspaces.length)],
                    ["Projets inclus", "10"],
                    ["Prototypes / projet", "5"],
                  ].map(([label, value]) => <div key={label} style={{ padding: 13, borderRadius: 11, background: "#f4f9fc" }}><small style={{ display: "block", color: "#7b91a0", fontSize: 10 }}>{label}</small><strong style={{ display: "block", marginTop: 5, color: "#173f5b", fontSize: 17 }}>{value}</strong></div>)}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16, marginTop: 20 }}>
                  <div><h3 style={{ margin: "0 0 8px", fontSize: 13 }}>Départements</h3>{orgDepartments.length ? orgDepartments.map((entry) => <p key={entry.id} style={{ margin: "6px 0", color: "#5f7d91", fontSize: 12 }}>▦ {entry.name}</p>) : <p style={{ color: "#8a9da8", fontSize: 11 }}>Aucun département actif enregistré.</p>}</div>
                  <div><h3 style={{ margin: "0 0 8px", fontSize: 13 }}>Espaces de travail</h3>{orgWorkspaces.length ? orgWorkspaces.map((entry) => <p key={entry.id} style={{ margin: "6px 0", color: "#5f7d91", fontSize: 12 }}>▧ {entry.name}</p>) : <p style={{ color: "#8a9da8", fontSize: 11 }}>Aucun espace actif enregistré.</p>}</div>
                </div>
                <div style={{ marginTop: 18, padding: 13, borderRadius: 10, background: "#f0f8fc", color: "#5f7d91", fontSize: 11, lineHeight: 1.7 }}>La visibilité des projets, données financières, documents et messages dépend de tes rôles et permissions. Le propriétaire principal reste protégé ; les changements de gouvernance sont audités.</div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
