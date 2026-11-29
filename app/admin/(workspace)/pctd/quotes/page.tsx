import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import Link from "next/link";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { PctdQuoteComposer } from "@/components/admin/pctd-quote-composer";

export const dynamic = "force-dynamic";

export default async function PctdQuotesAdminPage() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return <main style={{ padding: 30 }}>
      <AdminWorkspaceNav active="/admin/pctd/quotes" />
Connexion à Supabase indisponible.</main>;

  const { data, error } = await supabase.from("client_requests")
    .select("id,user_email,project_id,project_title,payload,admin_status,created_at")
    .in("admin_status", ["to_review", "verified", "negotiation", "changes_requested"])
    .order("created_at", { ascending: false })
    .limit(100);

  const requests = (data ?? []).map(row => ({
    ...row,
    payload: row.payload && typeof row.payload === "object" && !Array.isArray(row.payload) ? row.payload as Record<string, unknown> : {},
  }));
  const { data: tariffRows, error: tariffError } = await supabase.from("pctd_tariff_rules")
    .select("id,rule_key,label,capability_id,domain_ids,module_ids,billing_mode,unit_price_xof,unit_label,complexity_multipliers")
    .eq("status", "active")
    .order("label", { ascending: true });
  const tariffs = (tariffRows ?? []).map((row) => ({
    id: row.id,
    ruleKey: row.rule_key,
    label: row.label,
    capabilityId: row.capability_id,
    domainIds: row.domain_ids ?? [],
    moduleIds: row.module_ids?.length ? row.module_ids : undefined,
    billingMode: row.billing_mode,
    unitPriceXof: Number(row.unit_price_xof),
    unitLabel: row.unit_label,
    complexityMultipliers: row.complexity_multipliers ?? {},
  }));

  return (
    <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#17313b", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto" }}>
        <Link href="/admin/pctd" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Retour au PCTD</Link>
        <header style={{ margin: "22px 0" }}>
          <div style={{ color: "#168263", fontSize: 10, fontWeight: 800, letterSpacing: 2 }}>PCTD · ESPACE COMMERCIAL</div>
          <h1 style={{ margin: "7px 0", fontSize: "clamp(24px,4vw,34px)", color: "#102f3d" }}>Composition et publication des devis</h1>
          <p style={{ margin: 0, color: "#70848b", fontSize: 13 }}>Le moteur calcule les montants à partir des tarifs actifs. Les devis provisoires ne peuvent pas être publiés.</p>
        </header>
        {error && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ed", color: "#a33a2b", fontSize: 12 }}>Lecture des demandes impossible : {error.message}</p>}
        {tariffError && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ed", color: "#a33a2b", fontSize: 12 }}>Lecture du catalogue tarifaire impossible : {tariffError.message}</p>}\n        <PctdQuoteComposer requests={requests} tariffs={tariffs} />
      </div>
    </main>
  );
}
