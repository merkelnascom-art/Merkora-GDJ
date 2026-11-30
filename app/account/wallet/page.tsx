import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WalletDashboard } from "@/components/wallet/wallet-dashboard";
import { WalletTopUpForm } from "@/components/wallet/wallet-top-up-form";
import { ClientReferralPanel } from "@/components/account/client-referral-panel";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";

export default async function WalletPage() {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");

  return (
    <main className="mk-v2-page" style={{ minHeight: "100vh", padding: "2rem", color: "#f8f5ff" }}>
      <AccountWorkspaceNav active="/account/wallet" />
      <header className="mk-header">
        <Link className="mk-brand" href="/"><span className="mk-brand-mark">M</span><span><strong>MerKora</strong><small>ESPACE PERSONNEL · PORTEFEUILLE</small></span></Link>
        <Link className="mk-back-link" href="/account">Mon compte</Link>
      </header>
      <WalletDashboard />
      <WalletTopUpForm />
      <ClientReferralPanel />
    </main>
  );
}
