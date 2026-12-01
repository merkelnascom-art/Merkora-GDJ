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
  const requestIds = requests.map((request) => request.id);
  const { data: quoteGroups } = requestIds.length
    ? await supabase.from("client_quotes").select("id,request_id").in("request_id", requestIds)
    : { data: [] };
  const quoteGroupIds = (quoteGroups ?? []).map((quote) => quote.id);
  const { data: publishedVersions } = quoteGroupIds.length
    ? await supabase.from("client_quote_versions")
        .select("quote_id,version_number,snapshot")
        .in("quote_id", quoteGroupIds)
        .not("published_at", "is", null)
        .order("version_number", { ascending: false })
    : { data: [] };
  const publishedByQuote = new Map<string, { version: number; totalGdj: number }>();
  for (const version of publishedVersions ?? []) {
    if (publishedByQuote.has(version.quote_id)) continue;
    const snapshot = version.snapshot && typeof version.snapshot === "object" && !Array.isArray(version.snapshot)
      ? version.snapshot as Record<string, unknown>
      : {};
    const quote = snapshot.quote && typeof snapshot.quote === "object" && !Array.isArray(snapshot.quote)
      ? snapshot.quote as Record<string, unknown>
      : {};
    const total = Number(quote.customerTotalGdj ?? snapshot.customerTotalGdj ?? 0);
    publishedByQuote.set(version.quote_id, { version: version.version_number, totalGdj: Number.isSafeInteger(total) ? total : 0 });
  }
  const groupByRequest = new Map((quoteGroups ?? []).map((quote) => [quote.request_id, quote.id]));
  const requestsWithQuotes = requests.map((request) => {
    const groupId = groupByRequest.get(request.id);
    const published = groupId ? publishedByQuote.get(groupId) : undefined;
    return {
      ...request,
      autoQuotePublished: Boolean(published),
      autoQuoteVersion: published?.version,
      autoQuoteTotalGdj: published?.totalGdj,
    };
  });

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
        {tariffError && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ed", color: "#a33a2b", fontSize: 12 }}>Lecture du catalogue tarifaire impossible : {tariffError.message}</p>}
        <PctdQuoteComposer requests={requestsWithQuotes} tariffs={tariffs} />
      </div>
    </main>
  );
}
