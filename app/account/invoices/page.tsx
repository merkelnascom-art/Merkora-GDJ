import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClientGdjInvoicesPanel } from "@/components/account/client-gdj-invoices-panel";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";

export default async function ClientInvoicesPage() {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");

  return (
    <main className="mk-v2-page" style={{ minHeight: "100vh", padding: "2rem", color: "#f8f5ff" }}>
      <AccountWorkspaceNav active="/account/invoices" />
      <header className="mk-header">
        <Link className="mk-brand" href="/"><span className="mk-brand-mark">M</span><span><strong>MerKora</strong><small>ESPACE PERSONNEL · FACTURES</small></span></Link>
        <Link className="mk-back-link" href="/account">Mon compte</Link>
      </header>
      <ClientGdjInvoicesPanel />
    </main>
  );
}
