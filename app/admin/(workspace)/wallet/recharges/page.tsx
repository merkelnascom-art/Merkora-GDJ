import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import Link from "next/link";
import { reviewWalletTopUp, reviewMonnizPayment } from "./actions";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type TopUpRow = {
  id: string;
  wallet_number: string;
  display_name: string | null;
  payment_method: "celtiis" | "mtn";
  amount_xof: number;
  amount_gdj: number;
  external_reference: string | null;
  proof_object_path: string | null;
  status: string;
  created_at: string;
};

function money(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

const fieldStyle = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #d8e2e5", borderRadius: 8, padding: 10, fontSize: 12 };

type MonnizRow = { id:string; purpose:"wallet_topup"|"invoice"; amount_xof:number; amount_gdj:number; payer_name:string; external_reference:string; status:string; created_at:string; display_name:string|null; wallet_number:string|null; invoice_number:string|null };
type MonnizHistoryRow = MonnizRow & { review_note:string|null; reviewed_at:string|null; reviewer_name:string|null };

export default async function AdminWalletTopUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reviewed?: string; monnizReviewed?: string }>;
}) {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  const params = await searchParams;
  let rows: TopUpRow[] = [];
  let monnizRows: MonnizRow[] = [];
  let monnizHistory: MonnizHistoryRow[] = [];
  let loadError = "";

  if (!supabase) {
    loadError = "Connexion à Supabase indisponible.";
  } else {
    const [{ data, error }, monnizResult, historyResult] = await Promise.all([
      supabase.rpc("gdj_admin_pending_wallet_topups"),
      supabase.rpc("gdj_admin_pending_monniz_payments"),
      supabase.rpc("gdj_admin_monniz_payment_history"),
    ]);
    if (error) loadError = error.message;
    else rows = (data ?? []) as TopUpRow[];
    if (monnizResult.error) loadError = loadError || monnizResult.error.message;
    else monnizRows = (monnizResult.data ?? []) as MonnizRow[];
    if (historyResult.error) loadError = loadError || historyResult.error.message;
    else monnizHistory = (historyResult.data ?? []) as MonnizHistoryRow[];
  }

  const proofUrls = new Map<string, string>();
  if (supabase) {
    await Promise.all(rows.filter(row => row.proof_object_path).map(async row => {
      const { data } = await supabase.storage
        .from("gdj-wallet-topup-proofs")
        .createSignedUrl(row.proof_object_path!, 300);
      if (data?.signedUrl) proofUrls.set(row.id, data.signedUrl);
    }));
  }

  return (
    <main style={{ minHeight: "100vh", background: "#f3f6f8", padding: "28px clamp(16px,4vw,48px)", color: "#17313b", fontFamily: "Arial,Helvetica,sans-serif" }}>
      <AdminWorkspaceNav active="/admin/wallet/recharges" />

      <div style={{ maxWidth: 1120, margin: "0 auto" }}>
        <Link href="/admin/wallet" style={{ color: "#176b58", textDecoration: "none", fontSize: 12, fontWeight: 700 }}>← Retour au portefeuille GDJ</Link>
        <header style={{ margin: "22px 0" }}>
          <div style={{ color: "#168263", fontSize: 10, fontWeight: 800, letterSpacing: 2 }}>VALIDATION DES PAIEMENTS</div>
          <h1 style={{ margin: "7px 0", fontSize: "clamp(24px,4vw,34px)", color: "#102f3d" }}>Demandes de recharge GDJ</h1>
          <p style={{ margin: 0, color: "#70848b", fontSize: 13 }}>Vérifie le paiement reçu sur Celtiis ou MTN avant d'approuver le crédit. L'approbation crédite le portefeuille en une seule transaction sécurisée.</p>
        </header>

        {params.error && <p role="alert" style={{ background: "#fff0ed", color: "#a33a2b", borderRadius: 9, padding: 12, fontSize: 12 }}>{params.error}</p>}
        {params.reviewed && <p role="status" style={{ background: "#e7f5ef", color: "#176b58", borderRadius: 9, padding: 12, fontSize: 12 }}>Demande traitée : {params.reviewed === "approve" ? "paiement validé et GDJ crédités" : "demande refusée"}.</p>}
        {params.monnizReviewed && <p role="status" style={{ background: "#e7f5ef", color: "#176b58", borderRadius: 9, padding: 12, fontSize: 12 }}>Demande Monniz traitée : {params.monnizReviewed === "approve" ? "paiement vérifié et opération validée" : "demande refusée"}.</p>}
        {loadError && <p role="alert" style={{ background: "#fff0ed", color: "#a33a2b", borderRadius: 9, padding: 12, fontSize: 12 }}>Lecture indisponible : {loadError}. Vérifie que le schéma de recharge est activé.</p>}

        <section style={{ marginBottom: 22, display: "grid", gap: 14 }}>
          <header><h2 style={{ margin: "8px 0", color: "#102f3d", fontSize: 20 }}>Paiements Monniz · validation manuelle</h2><p style={{ margin: 0, color: "#70848b", fontSize: 12 }}>Compare la référence, le nom du payeur et le montant avec le relevé marchand Monniz. La validation est la seule action qui crédite un portefeuille ou acquitte une facture.</p></header>
          {monnizRows.length === 0 && <div style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 18, color: "#70848b", fontSize: 12 }}>Aucune demande Monniz en attente.</div>}
          {monnizRows.map(row => <article key={row.id} style={{ background: "#fff", border: "1px solid #b9d2ff", borderRadius: 14, padding: "clamp(16px,3vw,22px)", display: "grid", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div><div style={{ color: "#126bfa", fontSize: 10, fontWeight: 800 }}>MONNIZ · {row.purpose === "invoice" ? "RÈGLEMENT FACTURE" : "RECHARGE PORTEFEUILLE"}</div><h3 style={{ margin: "6px 0", fontSize: 17 }}>{row.display_name || "Client"}{row.wallet_number ? " · " + row.wallet_number : ""}</h3><div style={{ color: "#70848b", fontSize: 11 }}>{row.invoice_number ? "Facture " + row.invoice_number + " · " : ""}{new Date(row.created_at).toLocaleString("fr-FR")}</div></div>
              <div style={{ textAlign: "right" }}><strong style={{ display: "block", color: "#176b58", fontSize: 21 }}>{new Intl.NumberFormat("fr-FR").format(row.amount_xof)} FCFA</strong><span style={{ color: "#70848b", fontSize: 12 }}>{new Intl.NumberFormat("fr-FR").format(row.amount_gdj)} GDJ</span></div>
            </div>
            <div style={{ padding: 13, borderRadius: 10, background: "#f5f7f9", display: "grid", gap: 6, fontSize: 12 }}><div><strong>Nom déclaré :</strong> {row.payer_name}</div><div><strong>Référence Monniz :</strong> {row.external_reference}</div><div><strong>Demande :</strong> {row.id}</div></div>
            <form action={reviewMonnizPayment} style={{ display: "grid", gap: 10 }}>
              <input type="hidden" name="request_id" value={row.id}/>
              <label style={{ display: "grid", gap: 6, color: "#526b74", fontSize: 11, fontWeight: 700 }}>Note / motif de refus<textarea name="review_note" maxLength={500} rows={2} placeholder="Facultatif pour valider ; obligatoire pour refuser." style={{ ...fieldStyle, resize: "vertical" }}/></label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 9, flexWrap: "wrap" }}>
                <button type="submit" name="decision" value="reject" style={{ border: "1px solid #d9a9a2", borderRadius: 8, padding: "10px 15px", color: "#9b3b30", background: "#fff", fontWeight: 700, cursor: "pointer" }}>Refuser</button>
                <button type="submit" name="decision" value="approve" style={{ border: 0, borderRadius: 8, padding: "10px 15px", color: "#fff", background: "#126bfa", fontWeight: 800, cursor: "pointer" }}>Paiement confirmé — valider</button>
              </div>
            </form>
          </article>)}
        </section>

        <section style={{ marginBottom: 24, display: "grid", gap: 12 }}>
          <header>
            <h2 style={{ margin: "8px 0", color: "#102f3d", fontSize: 20 }}>Historique des paiements Monniz</h2>
            <p style={{ margin: 0, color: "#70848b", fontSize: 12 }}>Les 100 dernières déclarations, y compris les paiements validés et refusés. Les opérations déjà traitées ne peuvent pas être approuvées une seconde fois.</p>
          </header>
          {monnizHistory.length === 0 && <div style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 16, color: "#70848b", fontSize: 12 }}>Aucun paiement Monniz enregistré pour le moment.</div>}
          {monnizHistory.map(row => <article key={row.id} style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 12, padding: 15, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong style={{ color: "#173b48", fontSize: 13 }}>{row.display_name || "Client"} · {row.purpose === "invoice" ? "Facture " + (row.invoice_number || "—") : "Portefeuille " + (row.wallet_number || "—")}</strong>
                <div style={{ color: "#70848b", fontSize: 11, marginTop: 4 }}>{new Date(row.created_at).toLocaleString("fr-FR")} · {row.payer_name} · Réf. {row.external_reference}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <strong style={{ display: "block", color: "#173b48" }}>{money(row.amount_xof)} FCFA</strong>
                <span style={{ color: "#70848b", fontSize: 11 }}>{money(row.amount_gdj)} GDJ</span>
                <div style={{ marginTop: 4, color: row.status === "approved" ? "#176b58" : row.status === "rejected" ? "#a33a2b" : "#8a6b24", fontSize: 10, fontWeight: 800 }}>{row.status === "approved" ? "VALIDÉ" : row.status === "rejected" ? "REFUSÉ" : "EN ATTENTE"}</div>
              </div>
            </div>
            {row.reviewed_at && <div style={{ color: "#70848b", fontSize: 11 }}>Traité le {new Date(row.reviewed_at).toLocaleString("fr-FR")}{row.reviewer_name ? " par " + row.reviewer_name : ""}</div>}
            {row.review_note && <div style={{ padding: 9, borderRadius: 8, background: row.status === "rejected" ? "#fff0ed" : "#f5f7f9", color: row.status === "rejected" ? "#a33a2b" : "#526b74", fontSize: 11 }}>Note : {row.review_note}</div>}
          </article>)}
        </section>

        <section style={{ display: "grid", gap: 14 }}>
          {rows.length === 0 && !loadError && <div style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: 22, color: "#70848b", fontSize: 13 }}>Aucune demande en attente de vérification.</div>}
          {rows.map(row => (
            <article key={row.id} style={{ background: "#fff", border: "1px solid #e0e8ea", borderRadius: 14, padding: "clamp(16px,3vw,22px)", display: "grid", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 14, flexWrap: "wrap" }}>
                <div>
                  <div style={{ color: "#168263", fontSize: 10, fontWeight: 800, letterSpacing: 1 }}>{row.payment_method.toUpperCase()} · EN ATTENTE</div>
                  <h2 style={{ margin: "6px 0", fontSize: 18 }}>{row.display_name || "Client"} · {row.wallet_number}</h2>
                  <div style={{ color: "#70848b", fontSize: 11 }}>Demande {row.id} · {new Date(row.created_at).toLocaleString("fr-FR")}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <strong style={{ display: "block", color: "#176b58", fontSize: 22 }}>+{money(row.amount_gdj)} GDJ</strong>
                  <span style={{ color: "#70848b", fontSize: 12 }}>{money(row.amount_xof)} FCFA reçus à vérifier</span>
                </div>
              </div>

              <div style={{ display: "grid", gap: 7, padding: 13, borderRadius: 10, background: "#f5f7f9", fontSize: 12 }}>
                <div><strong>Moyen :</strong> {row.payment_method === "celtiis" ? "Celtiis Money" : "MTN Mobile Money"}</div>
                <div><strong>Référence de transaction :</strong> {row.external_reference || "Aucune — preuve photo fournie"}</div>
                <div><strong>Preuve :</strong> {proofUrls.has(row.id) ? <a href={proofUrls.get(row.id)} target="_blank" rel="noreferrer" style={{ color: "#176b58", fontWeight: 700 }}>Ouvrir le reçu (lien privé temporaire)</a> : row.proof_object_path ? "Reçu présent mais lien temporaire indisponible" : "Aucune photo jointe"}</div>
              </div>

              <form action={reviewWalletTopUp} style={{ display: "grid", gap: 10 }}>
                <input type="hidden" name="request_id" value={row.id} />
                <label style={{ display: "grid", gap: 6, color: "#526b74", fontSize: 11, fontWeight: 700 }}>
                  Note ou motif de refus
                  <textarea name="review_note" maxLength={500} rows={2} placeholder="Facultatif pour une validation ; obligatoire pour un refus." style={{ ...fieldStyle, resize: "vertical" }} />
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 9, flexWrap: "wrap" }}>
                  <button type="submit" name="decision" value="reject" style={{ border: "1px solid #d9a9a2", borderRadius: 8, padding: "10px 15px", color: "#9b3b30", background: "#fff", fontWeight: 700, cursor: "pointer" }}>Refuser la demande</button>
                  <button type="submit" name="decision" value="approve" style={{ border: 0, borderRadius: 8, padding: "10px 15px", color: "#fff", background: "#176b58", fontWeight: 800, cursor: "pointer" }}>Paiement vérifié — créditer {money(row.amount_gdj)} GDJ</button>
                </div>
              </form>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
