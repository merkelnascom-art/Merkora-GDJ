import Link from "next/link";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";

export const dynamic = "force-dynamic";

type InvoiceRow = {
  id: string; invoice_number: string; description: string; currency: string;
  total_amount: number; due_date: string | null; payment_status: string;
  paid_at: string | null; created_at: string; quote_version_id: string; client_user_id: string;
};
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("fr-FR").format(amount) + (currency === "XOF" ? " FCFA" : " " + currency);
const statusLabel: Record<string, string> = {
  unpaid: "À régler", pending: "Paiement en attente", paid: "Payée",
  cancelled: "Annulée", void: "Annulée", overdue: "En retard",
};

export default async function AdminInvoicesPage() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  if (!supabase) return <main style={{ padding: 28 }}><AdminWorkspaceNav active="/admin/invoices" /><p>Connexion à Supabase indisponible.</p></main>;

  const { data, error } = await supabase.from("client_invoices")
    .select("id,invoice_number,description,currency,total_amount,due_date,payment_status,paid_at,created_at,quote_version_id,client_user_id")
    .order("created_at", { ascending: false }).limit(500);

  if (error) return (
    <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#173642" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}><AdminWorkspaceNav active="/admin/invoices" />
        <h1>Registre des factures GDJ</h1>
        <section style={{ background: "#fff", border: "1px solid #dce6e8", borderRadius: 14, padding: 20 }}>
          <strong>Le registre des factures est momentanément indisponible.</strong>
          <p style={{ color: "#8a5b1b", fontSize: 12 }}>{error.message}</p>
        </section>
      </div>
    </main>
  );

  const invoices = (data ?? []) as InvoiceRow[];
  const versionIds = [...new Set(invoices.map(row => row.quote_version_id))];
  const versionsResult = versionIds.length ? await supabase.from("client_quote_versions").select("id,quote_id").in("id", versionIds) : { data: [], error: null };
  const quoteIds = [...new Set((versionsResult.data ?? []).map(row => row.quote_id))];
  const quotesResult = quoteIds.length ? await supabase.from("client_quotes").select("id,request_id").in("id", quoteIds) : { data: [], error: null };
  const requestIds = [...new Set((quotesResult.data ?? []).map(row => row.request_id))];
  const requestsResult = requestIds.length ? await supabase.from("client_requests").select("id,project_title").in("id", requestIds) : { data: [], error: null };
  const versionById = new Map((versionsResult.data ?? []).map(row => [row.id, row]));
  const quoteById = new Map((quotesResult.data ?? []).map(row => [row.id, row]));
  const requestById = new Map((requestsResult.data ?? []).map(row => [row.id, row]));
  const requestByInvoice = new Map<string, string>();
  for (const invoice of invoices) {
    const version = versionById.get(invoice.quote_version_id);
    const quote = version ? quoteById.get(version.quote_id) : null;
    const request = quote ? requestById.get(quote.request_id) : null;
    if (request?.project_title) requestByInvoice.set(invoice.id, request.project_title);
  }
  const paidCount = invoices.filter(row => row.payment_status === "paid").length;

  return (
    <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#173642" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <AdminWorkspaceNav active="/admin/invoices" />
        <Link href="/admin" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Tableau de bord</Link>
        <header style={{ margin: "22px 0 24px" }}>
          <div style={{ color: "#19745e", fontSize: 10, fontWeight: 800, letterSpacing: 1.5 }}>ADMINISTRATION · COMMERCE</div>
          <h1 style={{ margin: "7px 0", fontSize: 30 }}>Registre des factures GDJ</h1>
          <p style={{ color: "#667c84", lineHeight: 1.7 }}>Chaque ligne correspond à une facture réellement enregistrée dans MerKora. Les brouillons de devis ne sont pas des factures.</p>
        </header>
        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 18 }}>
          <article style={{ background: "#fff", border: "1px solid #dce6e8", borderRadius: 12, padding: 16 }}><strong style={{ display: "block", fontSize: 25 }}>{invoices.length}</strong><span>Factures enregistrées</span></article>
          <article style={{ background: "#fff", border: "1px solid #dce6e8", borderRadius: 12, padding: 16 }}><strong style={{ display: "block", fontSize: 25 }}>{paidCount}</strong><span>Factures payées</span></article>
          <article style={{ background: "#fff", border: "1px solid #dce6e8", borderRadius: 12, padding: 16 }}><strong style={{ display: "block", fontSize: 25 }}>{invoices.length - paidCount}</strong><span>Autres statuts</span></article>
        </section>
        {invoices.length === 0 ? (
          <section style={{ background: "#fff", border: "1px solid #dce6e8", borderRadius: 14, padding: 24 }}>
            <strong>Aucune facture n'est enregistrée dans cette base.</strong>
            <p style={{ color: "#667c84", lineHeight: 1.7 }}>Aucune facture ne peut être affichée ou considérée comme émise ici. Consulte les devis publiés et les décisions clients avant toute émission.</p>
            <Link href="/admin/pctd/quotes" style={{ color: "#176b58", fontWeight: 700 }}>Ouvrir les devis PCTD →</Link>
          </section>
        ) : (
          <section style={{ overflowX: "auto", background: "#fff", border: "1px solid #dce6e8", borderRadius: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, textAlign: "left" }}>
              <thead><tr>{["N° facture","Projet","Description","Montant","Statut","Émise le","Échéance"].map(label => <th key={label} style={{ padding: 13, borderBottom: "1px solid #e4ecee", color: "#667c84", fontSize: 11 }}>{label}</th>)}</tr></thead>
              <tbody>{invoices.map(invoice => <tr key={invoice.id}>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2", fontWeight: 700 }}>{invoice.invoice_number}</td>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2" }}>{requestByInvoice.get(invoice.id) ?? "Projet non associé"}</td>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2" }}>{invoice.description}</td>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2", whiteSpace: "nowrap" }}>{money(Number(invoice.total_amount), invoice.currency)}</td>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2" }}>{statusLabel[invoice.payment_status] ?? invoice.payment_status}</td>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2", whiteSpace: "nowrap" }}>{new Date(invoice.created_at).toLocaleDateString("fr-FR")}</td>
                <td style={{ padding: 13, borderBottom: "1px solid #edf1f2", whiteSpace: "nowrap" }}>{invoice.due_date ? new Date(invoice.due_date).toLocaleDateString("fr-FR") : "—"}</td>
              </tr>)}</tbody>
            </table>
          </section>
        )}
      </div>
    </main>
  );
}
