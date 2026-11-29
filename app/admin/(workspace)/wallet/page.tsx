import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import Link from "next/link";
import { creditGdjWallet } from "./actions";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type CreditRow = {
  id: string;
  wallet_number: string;
  display_name: string | null;
  amount_gdj: number;
  credit_source: string;
  external_reference: string | null;
  reason: string;
  created_at: string;
};

const inputStyle = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #d8e2e5", borderRadius: 9, padding: "11px 12px", color: "#173642", background: "#fff", fontSize: 12 };
const labelStyle = { display: "grid", gap: 6, color: "#526b74", fontSize: 11, fontWeight: 700 as const };
const cardStyle = { background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 18 };
const sourceLabels: Record<string, string> = {
  welcome: "Bienvenue",
  purchased: "Recharge achetée",
  promotional: "Promotion",
  subscription: "Abonnement",
  admin_adjustment: "Ajustement administrateur",
};

function money(value: number) { return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value); }

export default async function AdminWalletPage({ searchParams }: { searchParams: Promise<{ error?: string; credited?: string }> }) {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  const params = await searchParams;
  let credits: CreditRow[] = [];
  let loadError = "";
  if (!supabase) loadError = "Supabase n'est pas configuré.";
  else {
    const { data, error } = await supabase.rpc("gdj_admin_recent_wallet_credits");
    if (error) loadError = error.message;
    else credits = (data ?? []) as CreditRow[];
  }

  return <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#17313b", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <AdminWorkspaceNav active="/admin/wallet" />

    <div style={{ maxWidth: 1120, margin: "0 auto" }}>
      <Link href="/admin" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Retour au tableau de bord</Link>
      <header style={{ margin: "22px 0" }}>
        <div style={{ color: "#168263", fontSize: 10, fontWeight: 800, letterSpacing: 2 }}>CONTRÔLE DES CRÉDITS</div>
        <h1 style={{ margin: "7px 0", fontSize: "clamp(24px,4vw,34px)", color: "#102f3d" }}>Portefeuille GDJ</h1>
        <p style={{ margin: 0, color: "#70848b", fontSize: 13 }}>Crédits contrôlés, traçables et idempotents. Aucun crédit ne doit être attribué sans motif et preuve appropriée.</p>
      </header>

      <div style={{ margin: "14px 0" }}><Link href="/admin/wallet/recharges" style={{ display: "inline-flex", alignItems: "center", borderRadius: 9, padding: "11px 15px", background: "#176b58", color: "#fff", textDecoration: "none", fontSize: 12, fontWeight: 800 }}>Ouvrir les demandes de recharge en attente →</Link></div>

      {params.error && <p role="alert" style={{ background: "#fff0ed", color: "#a33a2b", borderRadius: 9, padding: 12, fontSize: 12 }}>{params.error}</p>}
      {params.credited && <p role="status" style={{ background: "#e7f5ef", color: "#176b58", borderRadius: 9, padding: 12, fontSize: 12 }}>Crédit enregistré. Le ledger et l'historique ont été mis à jour.</p>}
      {loadError && <p role="alert" style={{ background: "#fff0ed", color: "#a33a2b", borderRadius: 9, padding: 12, fontSize: 12 }}>Lecture indisponible : {loadError}. Vérifiez que les migrations GDJ sont présentes dans l'environnement.</p>}

      <section style={{ ...cardStyle, marginTop: 18 }}>
        <h2 style={{ margin: "0 0 8px", color: "#173b48", fontSize: 20 }}>Attribuer un crédit GDJ</h2>
        <p style={{ margin: "0 0 18px", color: "#70848b", fontSize: 12, lineHeight: 1.65 }}>Cette action est réservée à l'administrateur. Pour une recharge achetée, vérifiez d'abord le paiement FCFA auprès du moyen de paiement et renseignez sa référence. Cette page n'interroge ni ne confirme automatiquement un opérateur de paiement.</p>
        <form action={creditGdjWallet} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 13, alignItems: "end" }}>
          <label style={labelStyle}>Numéro du portefeuille<input required name="wallet_number" minLength={8} maxLength={64} placeholder="GDJ-…" style={inputStyle} /></label>
          <label style={labelStyle}>Montant (GDJ)<input required name="amount_gdj" type="number" min="1" step="1" placeholder="2000" style={inputStyle} /></label>
          <label style={labelStyle}>Origine du crédit<select required name="credit_source" defaultValue="purchased" style={inputStyle}><option value="purchased">Recharge achetée</option><option value="welcome">Bienvenue</option><option value="promotional">Promotion</option><option value="subscription">Abonnement</option><option value="admin_adjustment">Ajustement administrateur</option></select></label>
          <label style={labelStyle}>Référence externe / événement<input name="external_reference" maxLength={200} placeholder="Requise pour recharge et abonnement" style={inputStyle} /></label>
          <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Clé idempotente / référence interne unique<input required name="idempotency_key" minLength={8} maxLength={160} placeholder="ex. payment:REFERENCE-123 ou welcome:USER-UUID" style={inputStyle} /><small style={{ fontWeight: 400, lineHeight: 1.5 }}>Réutilisez exactement la même clé pour une nouvelle tentative du même crédit. Une clé déjà utilisée ne peut pas créditer une seconde fois.</small></label>
          <label style={{ ...labelStyle, gridColumn: "1 / -1" }}>Motif obligatoire<textarea required name="reason" minLength={5} maxLength={500} rows={3} placeholder="Expliquez le paiement vérifié ou la raison de l'attribution." style={{ ...inputStyle, resize: "vertical" }} /></label>
          <div style={{ gridColumn: "1 / -1", padding: 13, borderRadius: 10, background: "#fff8e9", color: "#7b5a22", fontSize: 11, lineHeight: 1.6 }}>Le parrainage reste désactivé tant que son montant officiel n'est pas confirmé. Les bonus de bienvenue et d'abonnement ne sont pas distribués automatiquement par ce formulaire.</div>
          <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}><button type="submit" style={{ border: 0, borderRadius: 9, padding: "12px 18px", background: "#176b58", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Enregistrer le crédit GDJ</button></div>
        </form>
      </section>

      <section style={{ ...cardStyle, marginTop: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div><h2 style={{ margin: 0, color: "#173b48", fontSize: 20 }}>Historique des crédits</h2><p style={{ margin: "5px 0 0", color: "#70848b", fontSize: 11 }}>50 dernières attributions · lecture seule</p></div>
          <span style={{ color: "#176b58", fontSize: 11, fontWeight: 800 }}>{credits.length} opération(s)</span>
        </div>
        {credits.length === 0 ? <p style={{ color: "#70848b", fontSize: 12 }}>Aucun crédit trouvé ou migrations GDJ non activées.</p> : <div style={{ display: "grid", marginTop: 12 }}>
          {credits.map(item => <article key={item.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, padding: "13px 0", borderTop: "1px solid #edf1f3" }}>
            <div style={{ minWidth: 0 }}><strong style={{ display: "block", fontSize: 13 }}>{item.display_name || "Profil sans nom"} · {item.wallet_number}</strong><span style={{ display: "block", marginTop: 4, color: "#748891", fontSize: 10 }}>{sourceLabels[item.credit_source] ?? item.credit_source} · {new Date(item.created_at).toLocaleString("fr-FR")}</span><span style={{ display: "block", marginTop: 4, color: "#526b74", fontSize: 11 }}>{item.reason}{item.external_reference ? ` · Réf. ${item.external_reference}` : ""}</span></div>
            <strong style={{ color: "#176b58", fontSize: 14 }}>+{money(item.amount_gdj)} GDJ</strong>
          </article>)}
        </div>}
      </section>
    </div>
  </main>;
}
