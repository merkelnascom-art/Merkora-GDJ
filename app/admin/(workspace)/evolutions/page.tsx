import Link from "next/link";
import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type EvolutionPayload = {
  isEvolutionRequest?: boolean;
  evolutionParentRequestId?: string;
  evolutionParentProjectId?: string;
  pctdScopeItems?: Array<{ id?: string; label?: string; capabilityId?: string; quantity?: number; tariffRuleId?: string }>;
};

const statusLabels: Record<string, string> = {
  to_review: "À examiner",
  verified: "Vérifiée",
  negotiation: "En discussion",
  changes_requested: "Précisions demandées",
  accepted: "Acceptée",
  rejected: "Refusée",
};

const money = (value: number) => new Intl.NumberFormat("fr-FR").format(value) + " FCFA";

export default async function AdminEvolutionsPage() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  const { data, error } = supabase
    ? await supabase.from("client_requests")
        .select("id,user_id,user_email,project_id,project_title,payload,admin_status,created_at")
        .order("created_at", { ascending: false })
        .limit(500)
    : { data: null, error: { message: "Connexion Supabase indisponible." } };

  const rows = (data ?? []).flatMap((row) => {
    const payload = row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
      ? row.payload as EvolutionPayload
      : {};
    return payload.isEvolutionRequest === true ? [{ ...row, payload }] : [];
  });

  const tariffIds = [...new Set(rows.flatMap(row => (row.payload.pctdScopeItems ?? [])
    .map(item => item.tariffRuleId).filter((id): id is string => Boolean(id))))];
  const { data: tariffRows } = supabase && tariffIds.length
    ? await supabase.from("pctd_tariff_rules").select("id,unit_price_xof").in("id", tariffIds)
    : { data: [] };
  const priceById = new Map((tariffRows ?? []).map(row => [row.id, Number(row.unit_price_xof)]));

  const totalPending = rows.filter(row => !["accepted", "rejected"].includes(row.admin_status ?? "")).length;
  const totalXof = (items: EvolutionPayload["pctdScopeItems"]) => (items ?? []).reduce((sum, item) => {
    const price = item.tariffRuleId ? priceById.get(item.tariffRuleId) ?? 0 : 0;
    return sum + price * Math.max(1, Number(item.quantity ?? 1));
  }, 0);

  return (
    <main style={{ minHeight: "100vh", background: "#f3f8fb", color: "#173b53", padding: "24px clamp(14px,3vw,36px)", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <AdminWorkspaceNav active="/admin/evolutions" />
        <header style={{ margin: "22px 0", padding: "26px clamp(18px,3vw,32px)", border: "1px solid #c8e8f8", borderRadius: 18, background: "linear-gradient(115deg,#e4f5ff,#effbf4)" }}>
          <span style={{ color: "#2588b5", fontSize: 10, fontWeight: 850, letterSpacing: 1.5 }}>ADMINISTRATION · PROJETS & PCTD</span>
          <h1 style={{ margin: "9px 0", fontSize: "clamp(25px,4vw,36px)" }}>Demandes d’évolution</h1>
          <p style={{ maxWidth: 820, margin: 0, color: "#5f7d91", fontSize: 13, lineHeight: 1.75 }}>Retrouve les évolutions demandées par les clients, vérifie le projet d’origine et les options tarifées, puis prépare le devis complémentaire dans le PCTD. Aucune somme n’est débitée depuis cet écran.</p>
        </header>

        {error && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ed", color: "#9c3d33", fontSize: 12 }}>Lecture impossible : {error.message}</p>}

        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
          {[
            ["Demandes d’évolution", String(rows.length)],
            ["À traiter", String(totalPending)],
            ["Acceptées", String(rows.filter(row => row.admin_status === "accepted").length)],
            ["Refusées", String(rows.filter(row => row.admin_status === "rejected").length)],
          ].map(([label, value]) => <article key={label} style={{ padding: 15, border: "1px solid #dceaf1", borderRadius: 12, background: "#fff" }}><small style={{ color: "#7b91a0", fontSize: 10 }}>{label}</small><strong style={{ display: "block", marginTop: 6, fontSize: 24 }}>{value}</strong></article>)}
        </section>

        <div style={{ display: "flex", justifyContent: "flex-end", margin: "16px 0" }}>
          <Link href="/admin/pctd/quotes" style={{ display: "inline-block", padding: "11px 15px", borderRadius: 9, background: "#176b58", color: "#fff", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>Ouvrir le compositeur PCTD</Link>
        </div>

        {rows.length === 0 ? (
          <section style={{ padding: 22, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
            <h2 style={{ marginTop: 0, fontSize: 18 }}>Aucune demande d’évolution pour le moment</h2>
            <p style={{ color: "#708795", fontSize: 13 }}>Les demandes envoyées depuis l’espace client apparaîtront ici automatiquement.</p>
          </section>
        ) : (
          <section style={{ display: "grid", gap: 12, marginTop: 16 }}>
            {rows.map(row => {
              const items = row.payload.pctdScopeItems ?? [];
              const amount = totalXof(items);
              return <article key={row.id} style={{ padding: 18, border: "1px solid #dceaf1", borderRadius: 14, background: "#fff" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <small style={{ color: "#2588b5", fontSize: 10, fontWeight: 800, letterSpacing: 1 }}>DEMANDE · {new Date(row.created_at).toLocaleString("fr-FR")}</small>
                    <h2 style={{ margin: "7px 0", fontSize: 19 }}>{row.project_title}</h2>
                    <p style={{ margin: 0, color: "#708795", fontSize: 11 }}>Client : {row.user_email || row.user_id} · Référence : {row.id}</p>
                  </div>
                  <span style={{ alignSelf: "start", padding: "7px 10px", borderRadius: 99, background: "#e8f3ef", color: "#176b58", fontSize: 11, fontWeight: 800 }}>{statusLabels[row.admin_status ?? ""] ?? row.admin_status ?? "Non défini"}</span>
                </div>
                <p style={{ margin: "12px 0 5px", color: "#536f7d", fontSize: 12 }}>Projet d’origine : <strong>{row.payload.evolutionParentRequestId ?? row.payload.evolutionParentProjectId ?? "Référence non renseignée"}</strong></p>
                <div style={{ display: "grid", gap: 7, marginTop: 12 }}>
                  {items.map((item, index) => <div key={item.id ?? index} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, padding: "9px 11px", borderRadius: 8, background: "#f7fafc", fontSize: 12 }}>
                    <span>{item.label ?? item.capabilityId ?? "Option"} × {item.quantity ?? 1}</span>
                    <strong>{item.tariffRuleId ? money((priceById.get(item.tariffRuleId) ?? 0) * Math.max(1, Number(item.quantity ?? 1))) : "Tarif à vérifier"}</strong>
                  </div>)}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 14, paddingTop: 12, borderTop: "1px solid #e8eff3" }}>
                  <strong style={{ fontSize: 15 }}>Estimation catalogue : {money(amount)}</strong>
                  <Link href="/admin/pctd/quotes" style={{ color: "#176b58", fontSize: 12, fontWeight: 800 }}>Préparer / vérifier le devis →</Link>
                </div>
              </article>;
            })}
          </section>
        )}
      </div>
    </main>
  );
}
