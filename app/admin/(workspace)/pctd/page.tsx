import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import Link from "next/link";
import { archiveTariff, saveTariff } from "./actions";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type TariffRow = {
  id: string; rule_key: string; label: string; description: string | null; capability_id: string;
  domain_ids: string[] | null; module_ids: string[] | null; billing_mode: string; unit_price_xof: number;
  unit_label: string; complexity_multipliers: Record<string, number> | null; status: string;
  valid_from: string | null; valid_until: string | null; version: number; updated_at: string;
};
type HistoryRow = { id: string; tariff_rule_id: string; rule_version: number; change_reason: string; changed_by: string | null; created_at: string };

const inputStyle = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #d8e2e5", borderRadius: 9, padding: "10px 11px", color: "#173642", background: "#fff", fontSize: 12 };
const labelStyle = { display: "grid", gap: 6, color: "#526b74", fontSize: 11, fontWeight: 700 as const };
const cardStyle = { background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 18 };

function money(value: number) { return new Intl.NumberFormat("fr-FR").format(value) + " FCFA"; }
function gdj(value: number) { return new Intl.NumberFormat("fr-FR").format(value * 4) + " GDJ"; }
function date(value: string) { return new Date(value).toLocaleDateString("fr-FR"); }

function TariffForm({ rule, create = false }: { rule?: TariffRow; create?: boolean }) {
  return <form action={saveTariff} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, alignItems: "end" }}>
    {rule && <input type="hidden" name="id" value={rule.id} />}
    {rule && <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Motif obligatoire de modification<input required name="change_reason" maxLength={500} placeholder="Expliquez pourquoi ce tarif est modifié" style={inputStyle} /></label>}
    <label style={labelStyle}>Clé unique<input required name="rule_key" defaultValue={rule?.rule_key ?? ""} readOnly={!create} placeholder="ex. gestion-apprenants" style={inputStyle} /></label>
    <label style={labelStyle}>Nom du tarif<input required name="label" defaultValue={rule?.label ?? ""} placeholder="Nom de la prestation" style={inputStyle} /></label>
    <label style={labelStyle}>Capacité technique<input required name="capability_id" defaultValue={rule?.capability_id ?? ""} placeholder="ex. learner-management" style={inputStyle} /></label>
    <label style={labelStyle}>Mode de facturation<select name="billing_mode" defaultValue={rule?.billing_mode ?? "fixed"} style={inputStyle}><option value="fixed">Forfait fixe</option><option value="variable">Variable / quantité</option><option value="included">Inclus dans l'offre</option><option value="manual_review">Évaluation manuelle</option></select></label>
    <label style={labelStyle}>Prix unitaire (FCFA)<input required type="number" min="0" step="1" name="unit_price_xof" defaultValue={rule?.unit_price_xof ?? 0} style={inputStyle} /></label>
    <label style={labelStyle}>Unité<input required name="unit_label" defaultValue={rule?.unit_label ?? "projet"} placeholder="projet, module, utilisateur..." style={inputStyle} /></label>
    <label style={labelStyle}>Domaines (IDs séparés par virgules)<input name="domain_ids" defaultValue={rule?.domain_ids?.join(", ") ?? ""} placeholder="commerce, education" style={inputStyle} /></label>
    <label style={labelStyle}>Modules (IDs séparés par virgules)<input name="module_ids" defaultValue={rule?.module_ids?.join(", ") ?? ""} placeholder="public-site, crm" style={inputStyle} /></label>
    <label style={labelStyle}>Valide à partir du<input type="date" name="valid_from" defaultValue={rule?.valid_from ?? ""} style={inputStyle} /></label>
    <label style={labelStyle}>Valide jusqu'au<input type="date" name="valid_until" defaultValue={rule?.valid_until ?? ""} style={inputStyle} /></label>
    <label style={labelStyle}>Statut<select name="status" defaultValue={rule?.status === "active" ? "active" : "draft"} style={inputStyle}><option value="draft">Brouillon</option><option value="active">Actif</option></select></label>
    <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Description<textarea name="description" rows={2} defaultValue={rule?.description ?? ""} style={{ ...inputStyle, resize: "vertical" }} /></label>
    <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Coefficients de complexité (JSON)<input name="complexity_multipliers" defaultValue={JSON.stringify(rule?.complexity_multipliers ?? { standard: 1 })} style={inputStyle} /><small style={{ fontWeight: 400 }}>Exemple : {"{\"simple\":0.8,\"standard\":1,\"complex\":1.5,\"very_complex\":2}"}. Aucun coefficient absent ne sera inventé.</small></label>
    <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}><button type="submit" style={{ border: 0, borderRadius: 9, padding: "11px 16px", background: "#176b58", color: "#fff", fontWeight: 800, cursor: "pointer" }}>{create ? "Créer le tarif" : "Enregistrer les modifications"}</button></div>
  </form>;
}

export default async function PctdAdminPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; archived?: string }> }) {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  const params = await searchParams;
  let rules: TariffRow[] = [];
  let history: HistoryRow[] = [];
  let loadError = "";
  if (!supabase) loadError = "Supabase n'est pas configuré pour cette session.";
  else {
    const [rulesResult, historyResult] = await Promise.all([
      supabase.from("pctd_tariff_rules").select("*").order("updated_at", { ascending: false }),
      supabase.from("pctd_tariff_history").select("id,tariff_rule_id,rule_version,change_reason,changed_by,created_at").order("created_at", { ascending: false }).limit(30),
    ]);
    if (rulesResult.error) loadError = rulesResult.error.message;
    else rules = (rulesResult.data ?? []) as TariffRow[];
    if (!historyResult.error) history = (historyResult.data ?? []) as HistoryRow[];
  }
  const active = rules.filter((rule) => rule.status === "active").length;
  const drafts = rules.filter((rule) => rule.status === "draft").length;
  const archived = rules.filter((rule) => rule.status === "archived").length;

  return <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#17313b", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <AdminWorkspaceNav active="/admin/pctd" />

    <div style={{ maxWidth: 1240, margin: "0 auto" }}>
      <Link href="/admin" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Retour au tableau de bord</Link>
      <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 14, margin: "22px 0" }}>
        <div><div style={{ color: "#168263", fontSize: 10, fontWeight: 800, letterSpacing: 2 }}>CENTRE DE CONTRÔLE FINANCIER</div><h1 style={{ margin: "7px 0", fontSize: "clamp(24px,4vw,34px)", color: "#102f3d" }}>PCTD · Tarification & devis</h1><p style={{ margin: 0, color: "#70848b", fontSize: 13 }}>Un référentiel commun aux parcours Catalogue, IDP et DRT.</p></div>
        <span style={{ background: "#e4f2ed", color: "#176b58", borderRadius: 99, padding: "8px 12px", fontSize: 10, fontWeight: 800 }}>ADMINISTRATEUR</span>
      </header>
      <div style={{ marginBottom: 16 }}>
        <Link href="/admin/pctd/quotes" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "11px 15px", borderRadius: 9, background: "#173f57", color: "#fff", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>
          Composer et publier les devis PCTD →
        </Link>
      </div>

      {params.error && <p role="alert" style={{ background: "#fff0ed", color: "#a33a2b", borderRadius: 9, padding: 12, fontSize: 12 }}>{params.error}</p>}
      {params.saved && <p role="status" style={{ background: "#e7f5ef", color: "#176b58", borderRadius: 9, padding: 12, fontSize: 12 }}>Tarif enregistré. L'historique a été alimenté par la base.</p>}
      {params.archived && <p role="status" style={{ background: "#e7f5ef", color: "#176b58", borderRadius: 9, padding: 12, fontSize: 12 }}>Tarif archivé. Il n'est plus sélectionnable pour les nouveaux calculs.</p>}
      {loadError && <p role="alert" style={{ background: "#fff0ed", color: "#a33a2b", borderRadius: 9, padding: 12, fontSize: 12 }}>Lecture impossible : {loadError}. Vérifiez que la migration PCTD a été appliquée dans l'environnement connecté.</p>}

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 18 }}>
        {[["Règles tarifaires", rules.length],["Actifs",active],["Brouillons",drafts],["Archivés",archived]].map(([title,value]) => <div key={title} style={{ ...cardStyle, padding: 15 }}><div style={{ color: "#758991", fontSize: 10, fontWeight: 700 }}>{title}</div><strong style={{ display: "block", fontSize: 25, marginTop: 6, color: "#143746" }}>{value}</strong></div>)}
      </section>

      <section style={{ ...cardStyle, marginBottom: 18 }}>
        <h2 style={{ margin: "0 0 5px", fontSize: 17 }}>Créer un tarif</h2><p style={{ margin: "0 0 16px", color: "#73858b", fontSize: 11 }}>Les prix sont saisis par l'administrateur. Aucun montant par défaut n'est proposé comme tarif officiel. Toute modification ou tout archivage exige un motif conservé dans l'historique.</p>
        <TariffForm create />
      </section>

      <section style={{ ...cardStyle, marginBottom: 18 }}>
        <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>Référentiel tarifaire</h2>
        {rules.length === 0 ? <p style={{ color: "#74878e", fontSize: 12 }}>Aucun tarif enregistré. Créez le premier tarif après validation de votre grille commerciale.</p> :
          <div style={{ display: "grid", gap: 12 }}>{rules.map((rule) => <details key={rule.id} style={{ border: "1px solid #e3eaec", borderRadius: 11, padding: 13 }}><summary style={{ cursor: "pointer", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, listStyle: "none" }}><strong style={{ flex: "1 1 220px", color: "#173c49", fontSize: 13 }}>{rule.label}</strong><span style={{ color: "#70838a", fontSize: 10 }}>{rule.rule_key} · v{rule.version}</span><span style={{ color: rule.status === "active" ? "#18734f" : rule.status === "draft" ? "#8b6a21" : "#7b8589", background: rule.status === "active" ? "#e6f4ed" : "#f0f2f3", borderRadius: 30, padding: "5px 8px", fontSize: 9, fontWeight: 800 }}>{rule.status.toUpperCase()}</span><strong style={{ color: "#176b58", fontSize: 12 }}>{rule.billing_mode === "included" ? "Inclus" : rule.billing_mode === "manual_review" ? "Sur étude" : money(rule.unit_price_xof) + " / " + rule.unit_label + " · " + gdj(rule.unit_price_xof)}</strong></summary><div style={{ marginTop: 14 }}>
              {rule.billing_mode !== "included" && rule.billing_mode !== "manual_review" && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 8, marginBottom: 14 }}>
                {(["simple", "standard", "complex", "very_complex"] as const).map((level) => {
                  const multiplier = rule.complexity_multipliers?.[level];
                  if (multiplier === undefined) return null;
                  const amount = Math.round(Number(rule.unit_price_xof) * multiplier);
                  const label = level === "simple" ? "Bas / simple" : level === "standard" ? "Moyen / standard" : level === "complex" ? "Élevé / complexe" : "Très élevé";
                  return <div key={level} style={{ padding: 10, borderRadius: 9, background: "#f3f8fa", border: "1px solid #e2ecef" }}>
                    <small style={{ display: "block", color: "#70838a", fontSize: 9 }}>{label}</small>
                    <strong style={{ display: "block", marginTop: 4, color: "#173c49", fontSize: 11 }}>{money(amount)}</strong>
                    <span style={{ display: "block", marginTop: 3, color: "#176b58", fontSize: 10, fontWeight: 800 }}>{gdj(amount)}</span>
                  </div>;
                })}
              </div>}
              <TariffForm rule={rule} />{rule.status !== "archived" && <form action={archiveTariff} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "end", marginTop: 12 }}><input type="hidden" name="id" value={rule.id} /><label style={labelStyle}>Motif obligatoire d’archivage<input required name="change_reason" maxLength={500} placeholder="Pourquoi ce tarif est-il archivé ?" style={inputStyle} /></label><button type="submit" style={{ border: "1px solid #e7c9c3", background: "#fff", color: "#a34c3d", borderRadius: 8, padding: "10px 12px", fontSize: 10, fontWeight: 800, cursor: "pointer" }}>Archiver ce tarif</button></form>}</div></details>)}</div>}
      </section>

      <section style={cardStyle}>
        <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Historique des modifications</h2>
        {history.length === 0 ? <p style={{ color: "#74878e", fontSize: 12 }}>Aucune modification enregistrée pour le moment.</p> : <div style={{ display: "grid", gap: 9 }}>{history.map((entry) => { const rule = rules.find((item) => item.id === entry.tariff_rule_id); return <div key={entry.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, borderBottom: "1px solid #edf1f2", paddingBottom: 9 }}><div><strong style={{ display: "block", color: "#24434e", fontSize: 11 }}>{rule?.label ?? "Tarif archivé ou non chargé"}</strong><span style={{ color: "#7a8c91", fontSize: 10 }}>Version {entry.rule_version} · {entry.change_reason}</span></div><time style={{ color: "#819096", fontSize: 10 }}>{date(entry.created_at)}</time></div>; })}</div>}
      </section>
      <p style={{ marginTop: 18, color: "#859398", fontSize: 10, lineHeight: 1.6 }}>Les tarifs actifs sont des données administratives. L'activation d'une règle ne publie pas automatiquement un devis client. Les devis restent soumis à validation administrative.</p>
    </div>
  </main>;
}
