import Link from "next/link";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { SUBSCRIPTION_PLANS } from "@/lib/subscriptions/entitlements";
import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const plan = SUBSCRIPTION_PLANS.organisation;
const money = (amount: number) => new Intl.NumberFormat("fr-FR").format(amount);

const roles = [
  ["Propriétaire principal", "Contrôle intégral, détention de l'organisation et transfert de propriété par procédure dédiée."],
  ["Administrateur", "Gestion des membres, rôles, projets, espaces et paramètres autorisés."],
  ["Responsable de département", "Gestion de son département, de ses membres et de ses projets."],
  ["Responsable de projet", "Suivi des tâches, documents et livrables des projets attribués."],
  ["Collaborateur", "Accès aux travaux, mises à jour et documents autorisés."],
  ["Auditeur", "Consultation des éléments d'audit et rapports financiers autorisés."],
  ["Partenaire externe", "Accès limité aux projets explicitement partagés et à leurs livrables."],
];

export default async function AdminOrganizationsPage() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  let organizations: Array<Record<string, any>> = [];
  let memberships: Array<Record<string, any>> = [];
  let subscriptionEvents: Array<Record<string, any>> = [];
  let dataError = "";
  if (supabase) {
    const orgResult = await supabase.from("organizations")
      .select("id,name,status,subscription_plan,included_seat_limit,additional_seats,subscription_period,subscription_status,subscription_price_xof,subscription_price_gdj,subscription_initial_bonus_gdj,subscription_renewal_base_gdj,subscription_renewal_loyalty_gdj,subscription_grace_days,subscription_auto_renew_enabled,subscription_expires_at,created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (orgResult.error) dataError = orgResult.error.message;
    else {
      organizations = orgResult.data ?? [];
      const ids = organizations.map((org) => String(org.id));
      if (ids.length) {
        const [memberResult, eventResult] = await Promise.all([
          supabase.from("organization_memberships").select("organization_id,role,status").in("organization_id", ids),
          supabase.from("organization_subscription_events").select("organization_id,event_type,amount_xof,amount_gdj,total_credit_gdj,created_at").in("organization_id", ids).order("created_at", { ascending: false }).limit(50),
        ]);
        if (!memberResult.error) memberships = memberResult.data ?? [];
        if (!eventResult.error) subscriptionEvents = eventResult.data ?? [];
      }
    }
  } else {
    dataError = "Connexion à Supabase indisponible.";
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f3f8fb", color: "#173b53", padding: "24px clamp(14px,3vw,36px)", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <AdminWorkspaceNav active="/admin/organizations" />
        <header style={{ margin: "22px 0", padding: "26px clamp(18px,3vw,32px)", border: "1px solid #c8e8f8", borderRadius: 18, background: "linear-gradient(115deg,#e4f5ff,#effbf4)" }}>
          <span style={{ color: "#2588b5", fontSize: 10, fontWeight: 850, letterSpacing: 1.5 }}>ADMINISTRATION · GOUVERNANCE & ABONNEMENTS</span>
          <h1 style={{ margin: "9px 0", fontSize: "clamp(25px,4vw,36px)" }}>Organisations MerKora GDJ</h1>
          <p style={{ maxWidth: 800, margin: 0, color: "#5f7d91", fontSize: 13, lineHeight: 1.75 }}>Référentiel des règles de l'offre Organisation : prix, crédits GDJ, capacités, hiérarchie, filiales, permissions, confidentialité et continuité des accès.</p>
        </header>

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
          {[
            ["Prix mensuel", money(plan.priceXof.monthly) + " FCFA"],
            ["Prix annuel", money(plan.priceXof.yearly) + " FCFA"],
            ["Prix mensuel équivalent en GDJ", money(plan.gdjEquivalentMonthly) + " GDJ"],
            ["Bonus initial", money(plan.initialBonusGdj) + " GDJ"],
            ["Bonus renouvellement", money(plan.renewalBaseGdj + plan.renewalLoyaltyGdj) + " GDJ"],
            ["Délai de grâce", plan.organizationGraceDays + " jours"],
          ].map(([label, value]) => <article key={label} style={{ padding: 16, border: "1px solid #dceaf1", borderRadius: 13, background: "#fff" }}><small style={{ color: "#7b91a0", fontSize: 10 }}>{label}</small><strong style={{ display: "block", marginTop: 7, color: "#173f5b", fontSize: 21 }}>{value}</strong></article>)}
        </section>

        <section style={{ marginTop: 16, padding: 20, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Organisations enregistrées</h2>
          {dataError && <p role="alert" style={{ color: "#9e382b", fontSize: 11 }}>Lecture du registre impossible : {dataError}</p>}
          {!dataError && organizations.length === 0 && <p style={{ color: "#708795", fontSize: 12 }}>Aucune organisation enregistrée pour le moment.</p>}
          <div style={{ display: "grid", gap: 10 }}>
            {organizations.map((organization) => {
              const orgMembers = memberships.filter((member) => member.organization_id === organization.id);
              const activeMembers = orgMembers.filter((member) => member.status === "active").length;
              const orgEvents = subscriptionEvents.filter((event) => event.organization_id === organization.id).slice(0, 4);
              return <article key={organization.id} style={{ padding: 15, border: "1px solid #e5edf2", borderRadius: 11, background: "#fbfdff" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10 }}>
                  <div><strong style={{ fontSize: 14 }}>{organization.name}</strong><p style={{ margin: "5px 0 0", color: "#708795", fontSize: 10 }}>{organization.subscription_plan.toUpperCase()} · {organization.status}</p></div>
                  <span style={{ padding: "6px 9px", borderRadius: 30, background: organization.subscription_status === "active" ? "#e5f7ed" : "#fff4e5", color: organization.subscription_status === "active" ? "#267d58" : "#93611d", fontSize: 9, fontWeight: 850 }}>{organization.subscription_status.toUpperCase()}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 8, marginTop: 12 }}>
                  {[
                    ["Prix", money(Number(organization.subscription_price_xof)) + " FCFA / " + (organization.subscription_period === "yearly" ? "an" : "mois")],
                    ["Équivalent GDJ", money(Number(organization.subscription_price_gdj)) + " GDJ"],
                    ["Membres actifs", String(activeMembers)],
                    ["Places au contrat", String(Number(organization.included_seat_limit) + Number(organization.additional_seats))],
                    ["Expire le", organization.subscription_expires_at ? new Date(organization.subscription_expires_at).toLocaleDateString("fr-FR") : "Non défini"],
                    ["Renouvellement auto", organization.subscription_auto_renew_enabled ? "Activé" : "Désactivé"],
                  ].map(([label, value]) => <div key={label} style={{ padding: 9, borderRadius: 8, background: "#f0f7fb" }}><small style={{ display: "block", color: "#8196a4", fontSize: 9 }}>{label}</small><strong style={{ display: "block", marginTop: 4, fontSize: 11 }}>{value}</strong></div>)}
                </div>
                {orgEvents.length > 0 && <div style={{ marginTop: 11, paddingTop: 10, borderTop: "1px solid #e5edf2" }}><small style={{ color: "#8196a4", fontSize: 9, fontWeight: 800 }}>DERNIERS ÉVÉNEMENTS D'ABONNEMENT</small>{orgEvents.map((event, index) => <p key={String(event.event_type) + index} style={{ margin: "5px 0", color: "#617b8d", fontSize: 10 }}>{String(event.event_type)} · {new Date(String(event.created_at)).toLocaleDateString("fr-FR")}</p>)}</div>}
              </article>;
            })}
          </div>
        </section>

        <section style={{ marginTop: 16, padding: 20, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Capacités incluses</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 10 }}>
            {[
              ["10 projets actifs", "Capacité incluse dans l'abonnement."],
              ["5 prototypes par projet", "Variantes de conception par dossier."],
              ["Départements extensibles", "Organisation du groupe par métier ou filiale."],
              ["Espaces extensibles", "Espaces de travail dédiés aux équipes."],
              ["Places contractuelles", "Nombre de collaborateurs défini par contrat ; places supplémentaires tarifées à part."],
              ["Multi-entités", "Chaque filiale peut disposer d'un administrateur local."],
            ].map(([title, description]) => <div key={title} style={{ padding: 13, borderRadius: 10, background: "#f4f9fc" }}><strong style={{ fontSize: 12 }}>{title}</strong><p style={{ margin: "6px 0 0", color: "#708795", fontSize: 11, lineHeight: 1.6 }}>{description}</p></div>)}
          </div>
        </section>

        <section style={{ marginTop: 16, padding: 20, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Rôles et responsabilités</h2>
          <div style={{ display: "grid", gap: 9 }}>
            {roles.map(([role, description]) => <div key={role} style={{ display: "grid", gridTemplateColumns: "minmax(180px,240px) minmax(0,1fr)", gap: 12, padding: "10px 0", borderBottom: "1px solid #edf2f5" }}><strong style={{ fontSize: 12 }}>{role}</strong><span style={{ color: "#708795", fontSize: 11, lineHeight: 1.6 }}>{description}</span></div>)}
          </div>
        </section>

        <section style={{ marginTop: 16, padding: 20, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Règles de gouvernance obligatoires</h2>
          <ul style={{ margin: 0, paddingLeft: 19, display: "grid", gap: 9, color: "#5f7788", fontSize: 12, lineHeight: 1.7 }}>
            <li>Le groupe conserve le contrôle central des paramètres autorisés ; un administrateur local ne modifie pas les réglages du groupe sans permission.</li>
            <li>Les données financières et confidentielles sont compartimentées par organisation, filiale, département, espace et projet.</li>
            <li>Les projets et documents appartiennent à l'organisation ; le départ d'un membre ne les supprime pas et ne retire pas les droits du propriétaire.</li>
            <li>Le propriétaire principal ne peut pas être supprimé ou rétrogradé par une action ordinaire. Le dernier propriétaire doit désigner un successeur qui accepte le transfert.</li>
            <li>Les suppressions de projets passent par une corbeille de 7 jours et sont demandées par le propriétaire du projet ou de l'organisation selon le périmètre.</li>
            <li>Les actions sensibles et changements de rôles sont inscrits dans un journal d'audit append-only.</li>
            <li>À expiration, le délai de grâce Organisation est de 20 jours. Les documents et historiques restent conservés ; aucune suppression immédiate n'est déclenchée.</li>
            <li>Le renouvellement automatique est désactivé par défaut. Le bonus de fidélité est crédité uniquement après paiement réussi.</li>
          </ul>
        </section>

        <section style={{ marginTop: 16, padding: 17, borderRadius: 13, background: "#eaf5fb", color: "#5f7788", fontSize: 11, lineHeight: 1.7 }}>
          <strong style={{ color: "#173f5b" }}>Contrôle financier</strong>
          <p style={{ margin: "6px 0 0" }}>Le renouvellement mensuel débite le montant de l'abonnement selon le parcours de paiement autorisé, puis crédite 40 000 GDJ de base et 20 000 GDJ de fidélité après confirmation. Les coûts réels des fournisseurs d'hébergement, d'IA, d'e-mail, de SMS et de WhatsApp restent des coûts internes MerKora et ne sont pas ajoutés comme frais cachés aux clients.</p>
        </section>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
          <Link href="/admin/pctd" style={{ padding: "11px 14px", borderRadius: 9, background: "#173f57", color: "#fff", textDecoration: "none", fontSize: 11, fontWeight: 800 }}>Ouvrir le registre tarifaire PCTD →</Link>
          <Link href="/admin/requests" style={{ padding: "11px 14px", borderRadius: 9, background: "#fff", border: "1px solid #dceaf1", color: "#176b58", textDecoration: "none", fontSize: 11, fontWeight: 800 }}>Voir les demandes clients →</Link>
        </div>
      </div>
    </main>
  );
}
