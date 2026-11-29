import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import Link from "next/link";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { FactoryLaunchManager } from "@/components/admin/factory-launch-manager";

export const dynamic = "force-dynamic";

type Row = {
  outboxId: string;
  requestId: string;
  projectId: string | null;
  projectTitle: string;
  clientUserId: string;
  invoiceNumber: string;
  totalXof: number;
  status: string;
  launchMode: "automatic" | "staff_required" | null;
  budgetApproved: boolean;
  budgetLimitXof: number | null;
};

export default async function AdminFactoryLaunchPage() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return <main style={{ padding: 28 }}>
      <AdminWorkspaceNav active="/admin/factory-launch" />
Connexion à Supabase indisponible.</main>;

  const { data: outboxes, error } = await supabase.from("gdj_factory_handoff_outbox")
    .select("id,invoice_id,client_user_id,status,launch_mode,dispatch_budget_approved_at,dispatch_budget_limit_xof,created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return (
      <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#173642" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto" }}>
          <Link href="/admin" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Tableau de bord</Link>
          <h1 style={{ marginTop: 22 }}>Lancement de la Fabrique</h1>
          <section style={{ background: "#fff", border: "1px solid #dce6e8", borderRadius: 14, padding: 20 }}>
            <strong>Le suivi des transmissions GDJ n'est pas encore activé.</strong>
            <p style={{ color: "#667c84", lineHeight: 1.7 }}>La migration de facturation et de file d'attente doit d'abord être validée et appliquée à un environnement de test.</p>
            <p style={{ color: "#8a5b1b", fontSize: 11 }}>Détail technique : {error.message}</p>
          </section>
        </div>
      </main>
    );
  }

  const invoiceIds = [...new Set((outboxes ?? []).map(row => row.invoice_id))];
  const invoicesResult = invoiceIds.length
    ? await supabase.from("client_invoices").select("id,invoice_number,total_amount,quote_version_id").in("id", invoiceIds)
    : { data: [], error: null };
  const versionIds = [...new Set((invoicesResult.data ?? []).map(row => row.quote_version_id))];
  const versionsResult = versionIds.length
    ? await supabase.from("client_quote_versions").select("id,quote_id").in("id", versionIds)
    : { data: [], error: null };
  const quoteIds = [...new Set((versionsResult.data ?? []).map(row => row.quote_id))];
  const quotesResult = quoteIds.length
    ? await supabase.from("client_quotes").select("id,request_id").in("id", quoteIds)
    : { data: [], error: null };
  const requestIds = [...new Set((quotesResult.data ?? []).map(row => row.request_id))];
  const requestsResult = requestIds.length
    ? await supabase.from("client_requests").select("id,project_id,project_title").in("id", requestIds)
    : { data: [], error: null };

  const invoiceById = new Map((invoicesResult.data ?? []).map(row => [row.id, row]));
  const versionById = new Map((versionsResult.data ?? []).map(row => [row.id, row]));
  const quoteById = new Map((quotesResult.data ?? []).map(row => [row.id, row]));
  const requestById = new Map((requestsResult.data ?? []).map(row => [row.id, row]));

  const rows: Row[] = (outboxes ?? []).flatMap(outbox => {
    const invoice = invoiceById.get(outbox.invoice_id);
    const version = invoice ? versionById.get(invoice.quote_version_id) : null;
    const quote = version ? quoteById.get(version.quote_id) : null;
    const clientRequest = quote ? requestById.get(quote.request_id) : null;
    if (!invoice || !quote || !clientRequest) return [];
    return [{
      outboxId: outbox.id,
      requestId: clientRequest.id,
      projectId: clientRequest.project_id,
      projectTitle: clientRequest.project_title ?? "Projet MerKora",
      clientUserId: outbox.client_user_id,
      invoiceNumber: invoice.invoice_number,
      totalXof: Number(invoice.total_amount),
      status: outbox.status,
      launchMode: outbox.launch_mode === "automatic" || outbox.launch_mode === "staff_required" ? outbox.launch_mode : null,
      budgetApproved: Boolean(outbox.dispatch_budget_approved_at && Number(outbox.dispatch_budget_limit_xof) > 0),
      budgetLimitXof: Number.isSafeInteger(Number(outbox.dispatch_budget_limit_xof)) && Number(outbox.dispatch_budget_limit_xof) > 0
        ? Number(outbox.dispatch_budget_limit_xof) : null,
    }];
  });

  return (
    <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#173642" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <Link href="/admin" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Tableau de bord</Link>
        <header style={{ margin: "22px 0 24px" }}>
          <div style={{ color: "#19745e", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>ESPACE ADMINISTRATEUR · FABRIQUE</div>
          <h1 style={{ margin: "7px 0", fontSize: 30 }}>Lancement des projets</h1>
          <p style={{ color: "#667c84", lineHeight: 1.7 }}>Classe chaque dossier selon son parcours métier. L'autorisation du budget externe est distincte du paiement GDJ et reste obligatoire avant tout Sandbox payant.</p>
        </header>
        <FactoryLaunchManager rows={rows} />
      </div>
    </main>
  );
}
