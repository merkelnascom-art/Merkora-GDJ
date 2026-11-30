import Link from "next/link";
import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import { createOrganizationDepartment, createOrganizationWorkspace, updateOrganizationMember } from "./actions";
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
  subscription_period: string;
  subscription_status: string;
  subscription_price_xof: number;
  subscription_price_gdj: number;
  subscription_initial_bonus_gdj: number;
  subscription_renewal_base_gdj: number;
  subscription_renewal_loyalty_gdj: number;
  subscription_grace_days: number;
  subscription_auto_renew_enabled: boolean;
  subscription_expires_at: string | null;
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

export default async function ClientOrganizationPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const params = await searchParams;
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");
  const supabase = await getSupabaseServerClient();

  let memberships: Membership[] = [];
  let organizations: Organization[] = [];
  let departments: Array<{ id: string; organization_id: string; name: string; status: string }> = [];
  let workspaces: Array<{ id: string; organization_id: string; name: string; department_id: string | null; status: string }> = [];
  let organizationMembers: Array<{ id: string; organization_id: string; user_id: string; role: string; status: string }> = [];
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
        const [orgResult, deptResult, workspaceResult, memberListResult] = await Promise.all([
          supabase.from("organizations").select("id,name,status,subscription_plan,included_seat_limit,additional_seats,subscription_period,subscription_status,subscription_price_xof,subscription_price_gdj,subscription_initial_bonus_gdj,subscription_renewal_base_gdj,subscription_renewal_loyalty_gdj,subscription_grace_days,subscription_auto_renew_enabled,subscription_expires_at").in("id", organizationIds),
          supabase.from("organization_departments").select("id,organization_id,name,status").in("organization_id", organizationIds),
          supabase.from("organization_workspaces").select("id,organization_id,name,department_id,status").in("organization_id", organizationIds),
          supabase.from("organization_memberships").select("id,organization_id,user_id,role,status").in("organization_id", organizationIds),
        ]);
        if (orgResult.error) loadError = orgResult.error.message;
        else organizations = (orgResult.data ?? []) as Organization[];
        if (!deptResult.error) departments = deptResult.data ?? [];
        if (!workspaceResult.error) workspaces = workspaceResult.data ?? [];
        if (!memberListResult.error) organizationMembers = memberListResult.data ?? [];
      }
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f5faff", color: "#173b53", padding: "28px clamp(16px,4vw,42px)", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <AccountWorkspaceNav active="/account/organization" />
        <nav style={{ display: "flex", flexWrap: "wrap", gap: 9, marginBottom: 24 }}>
          <Link href="/account" style={{ color: "#168bc5", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>← Espace client</Link>
          <Link href="/subscriptions" style={{ color: "#168bc5", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>Voir les abonnements</Link>
        </nav>
        <header style={{ padding: "28px clamp(18px,4vw,36px)", border: "1px solid #c8e8f8", borderRadius: 18, background: "linear-gradient(115deg,#e4f5ff,#effbf4)" }}>
          <span style={{ color: "#2588b5", fontSize: 10, fontWeight: 850, letterSpacing: 1.5 }}>MERKORA GDJ · ESPACE ORGANISATION</span>
          <h1 style={{ margin: "10px 0", fontSize: "clamp(26px,4vw,38px)" }}>Ton organisation, ses équipes et ses espaces.</h1>
          <p style={{ maxWidth: 760, margin: 0, color: "#5f7d91", fontSize: 13, lineHeight: 1.75 }}>Un environnement de travail structuré autour des propriétaires, administrateurs, départements, collaborateurs et projets. Les informations affichées respectent les permissions de ton compte.</p>
        </header>

        {params.error && <p role="alert" style={{ marginTop: 16, padding: 12, borderRadius: 9, background: "#fff0ed", color: "#9e382b", fontSize: 12 }}>Action impossible : {({
          cloud_unavailable: "Connexion cloud indisponible.",
          permission_denied: "Tu ne disposes pas des permissions de gestion pour cette organisation.",
          invalid_department: "Le nom du département doit contenir entre 2 et 120 caractères.",
          department_create_failed: "Le département n'a pas pu être créé.",
          invalid_workspace: "Les informations de l'espace de travail sont invalides.",
          workspace_create_failed: "L'espace de travail n'a pas pu être créé.",
          invalid_member_change: "Les paramètres de membre sont invalides.",
          member_update_failed: "La modification du membre n'a pas pu être enregistrée.",
        } as Record<string, string>)[params.error] ?? "Une erreur est survenue."}</p>}
        {params.saved && <p role="status" style={{ marginTop: 16, padding: 12, borderRadius: 9, background: "#e7f5ef", color: "#176b58", fontSize: 12 }}>Modification enregistrée dans l'espace Organisation.</p>}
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
            const orgMembers = organizationMembers.filter((entry) => entry.organization_id === organization.id);
            const canManage = membership?.status === "active" && ["owner", "admin"].includes(membership.role);
            return (
              <section key={organization.id} style={{ padding: 22, border: "1px solid #dceaf1", borderRadius: 15, background: "#fff" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
                  <div><span style={{ color: "#2588b5", fontSize: 9, fontWeight: 850, letterSpacing: 1.2 }}>ORGANISATION</span><h2 style={{ margin: "6px 0", fontSize: 22 }}>{organization.name}</h2><span style={{ color: "#6c8292", fontSize: 11 }}>{roleNames[membership?.role ?? ""] ?? membership?.role} · {membership?.status === "active" ? "Accès actif" : "Accès suspendu"}</span></div>
                  <span style={{ alignSelf: "start", padding: "7px 10px", borderRadius: 30, background: organization.status === "active" ? "#e6f7ee" : "#fff4e5", color: organization.status === "active" ? "#267d58" : "#9b6a23", fontSize: 10, fontWeight: 800 }}>{organization.status === "active" ? "ACTIVE" : organization.status.toUpperCase()}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10, marginTop: 18 }}>
                  {[
                    ["Offre", organization.subscription_plan.toUpperCase()],
                    ["Abonnement", organization.subscription_status.toUpperCase()],
                    ["Prix de la période", new Intl.NumberFormat("fr-FR").format(organization.subscription_price_xof) + " FCFA / " + (organization.subscription_period === "yearly" ? "an" : "mois")],
                    ["Équivalent GDJ", new Intl.NumberFormat("fr-FR").format(organization.subscription_price_gdj) + " GDJ"],
                    ["Expiration", organization.subscription_expires_at ? new Date(organization.subscription_expires_at).toLocaleDateString("fr-FR") : "À définir"],
                    ["Délai de grâce", organization.subscription_grace_days + " jours"],
                    ["Bonus initial", new Intl.NumberFormat("fr-FR").format(organization.subscription_initial_bonus_gdj) + " GDJ"],
                    ["Bonus renouvellement", new Intl.NumberFormat("fr-FR").format(organization.subscription_renewal_base_gdj + organization.subscription_renewal_loyalty_gdj) + " GDJ"],
                    ["Renouvellement automatique", organization.subscription_auto_renew_enabled ? "Activé" : "Désactivé"],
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
                <section style={{ marginTop: 20 }}>
                  <h3 style={{ margin: "0 0 9px", fontSize: 13 }}>Membres et permissions</h3>
                  {orgMembers.map((member) => <div key={member.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: "1px solid #edf2f5" }}>
                    <div><strong style={{ display: "block", fontSize: 11 }}>{roleNames[member.role] ?? member.role}</strong><small style={{ color: "#8a9da8", fontSize: 9 }}>{member.user_id.slice(0, 8)}… · {member.status}</small></div>
                    {canManage && member.role !== "owner" && <form action={updateOrganizationMember} style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <input type="hidden" name="organization_id" value={organization.id} />
                      <input type="hidden" name="membership_id" value={member.id} />
                      <select name="role" defaultValue={member.role} style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: "7px 8px", fontSize: 10 }}>
                        <option value="admin">Administrateur</option><option value="department_manager">Responsable département</option><option value="project_manager">Responsable projet</option><option value="collaborator">Collaborateur</option><option value="auditor">Auditeur</option><option value="external_partner">Partenaire externe</option>
                      </select>
                      <select name="status" defaultValue={member.status} style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: "7px 8px", fontSize: 10 }}>
                        <option value="active">Actif</option><option value="suspended">Suspendu</option><option value="revoked">Révoqué</option>
                      </select>
                      <button type="submit" style={{ border: 0, borderRadius: 7, padding: "7px 10px", background: "#e7f3fa", color: "#176b9b", fontSize: 10, fontWeight: 800 }}>Enregistrer</button>
                    </form>}
                  </div>)}
                  {canManage && <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
                    <form action={createOrganizationDepartment} style={{ display: "grid", gap: 8, padding: 13, borderRadius: 10, background: "#f4f9fc" }}>
                      <strong style={{ fontSize: 11 }}>Créer un département</strong>
                      <input type="hidden" name="organization_id" value={organization.id} />
                      <input name="name" required minLength={2} maxLength={120} placeholder="Nom du département" style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: 9, fontSize: 11 }} />
                      <input name="description" maxLength={500} placeholder="Description (facultative)" style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: 9, fontSize: 11 }} />
                      <button type="submit" style={{ border: 0, borderRadius: 7, padding: 9, background: "#176b58", color: "#fff", fontSize: 10, fontWeight: 800 }}>Ajouter le département</button>
                    </form>
                    <form action={createOrganizationWorkspace} style={{ display: "grid", gap: 8, padding: 13, borderRadius: 10, background: "#f4f9fc" }}>
                      <strong style={{ fontSize: 11 }}>Créer un espace de travail</strong>
                      <input type="hidden" name="organization_id" value={organization.id} />
                      <input name="name" required minLength={2} maxLength={120} placeholder="Nom de l'espace" style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: 9, fontSize: 11 }} />
                      <select name="department_id" style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: 9, fontSize: 11 }}><option value="">Sans département associé</option>{orgDepartments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
                      <select name="visibility" style={{ border: "1px solid #d8e5ec", borderRadius: 7, padding: 9, fontSize: 11 }}><option value="restricted">Accès restreint</option><option value="organization">Visible à l'organisation</option></select>
                      <button type="submit" style={{ border: 0, borderRadius: 7, padding: 9, background: "#176b58", color: "#fff", fontSize: 10, fontWeight: 800 }}>Ajouter l'espace</button>
                    </form>
                  </div>}
                </section>
                <div style={{ marginTop: 18, padding: 13, borderRadius: 10, background: "#f0f8fc", color: "#5f7d91", fontSize: 11, lineHeight: 1.7 }}>La visibilité des projets, données financières, documents et messages dépend de tes rôles et permissions. Le propriétaire principal reste protégé ; les changements de gouvernance sont audités. Les invitations externes et transferts de propriété nécessitent des parcours dédiés distincts.</div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
