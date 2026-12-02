"use client";

import { useEffect, useState } from "react";

type Tx = {
  reference?: string; type?: string; status?: string; amount?: number; reseau?: string;
  phone_number?: string; financial_transaction_id?: string | null; custom_id?: string;
  description?: string; reason?: string | null; date?: string;
};
type History = { requestId: string; status: string; rowCount: number; resultFormat: string; resultUrl: string | null; expiresAt: string | null; date: string; data: Tx[] };

const inputStyle: React.CSSProperties = { border: "1px solid #d8deea", borderRadius: 9, padding: 10, background: "#fff", color: "#172033", width: "100%", boxSizing: "border-box" };
const labelStyle: React.CSSProperties = { display: "grid", gap: 6, fontSize: 12, fontWeight: 700, color: "#475467" };
const today = new Date().toISOString().slice(0, 10);
const monthStart = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

export function FeexpayHistoryPanel() {
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(today);
  const [type, setType] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [network, setNetwork] = useState("ALL");
  const [mode, setMode] = useState<"direct" | "async">("direct");
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [histories, setHistories] = useState<History[]>([]);
  const [requestId, setRequestId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadHistories() {
    const response = await fetch("/api/admin/feexpay/history", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (response.ok) setHistories(Array.isArray(body.histories) ? body.histories : []);
  }
  useEffect(() => { void loadHistories(); }, []);

  async function requestHistory() {
    setBusy(true); setError(""); setMessage(""); setTransactions([]);
    try {
      const response = await fetch("/api/admin/feexpay/history", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start_date: startDate, end_date: endDate, type, status, reseau: network, mode }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "La demande d'historique a échoué.");
      if (mode === "direct") {
        const payload = body.data && typeof body.data === "object" && Array.isArray(body.data.data) ? body.data.data : Array.isArray(body.data) ? body.data : [];
        setTransactions(payload);
        setMessage("Consultation terminée : " + String(body.total ?? payload.length) + " transaction(s) retournée(s).");
      } else {
        const data = body.data && typeof body.data === "object" ? body.data : {};
        const id = typeof data.request_id === "string" ? data.request_id : "";
        setRequestId(id);
        setMessage(id ? "Demande asynchrone enregistrée. Identifiant : " + id : "Demande asynchrone envoyée.");
      }
      await loadHistories();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Erreur inattendue."); }
    finally { setBusy(false); }
  }

  async function checkRequest() {
    if (!requestId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/feexpay/history?requestId=" + encodeURIComponent(requestId), { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Suivi impossible.");
      const data = body.data && typeof body.data === "object" ? body.data : {};
      setMessage("Demande " + requestId + " · statut : " + String(data.status ?? "inconnu") +
        (data.row_count !== undefined ? " · " + String(data.row_count) + " lignes" : ""));
      await loadHistories();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Suivi impossible."); }
    finally { setBusy(false); }
  }

  const txs = transactions;
  return <main style={{ minHeight: "100vh", background: "#f6f7fb", color: "#172033", padding: "clamp(18px,4vw,42px)", fontFamily: "Arial,sans-serif" }}>
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ color: "#6d65c8", fontSize: 11, fontWeight: 800, letterSpacing: 1.5 }}>FEEXPAY V2 · ADMINISTRATION</p>
        <h1 style={{ fontSize: "clamp(28px,5vw,40px)", margin: "8px 0" }}>Historique des transactions</h1>
        <p style={{ color: "#667085", lineHeight: 1.6 }}>Consultation des PayIn et PayOut de la boutique MerKora. Les périodes directes sont limitées à 31 jours et 500 résultats par FeexPay.</p>
      </header>
      <section style={{ background: "#fff", border: "1px solid #e2e5ed", borderRadius: 16, padding: 18, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
        <label style={labelStyle}>Date de début<input type="date" value={startDate} onChange={e=>setStartDate(e.target.value)} style={inputStyle}/></label>
        <label style={labelStyle}>Date de fin<input type="date" value={endDate} onChange={e=>setEndDate(e.target.value)} style={inputStyle}/></label>
        <label style={labelStyle}>Type<select value={type} onChange={e=>setType(e.target.value)} style={inputStyle}><option value="ALL">PayIn + PayOut</option><option value="PAYIN">PayIn</option><option value="PAYOUT">PayOut</option></select></label>
        <label style={labelStyle}>Statut<select value={status} onChange={e=>setStatus(e.target.value)} style={inputStyle}><option value="ALL">Tous</option><option value="PENDING">En attente</option><option value="SUCCESSFUL">Réussi</option><option value="FAILED">Échoué</option></select></label>
        <label style={labelStyle}>Réseau<select value={network} onChange={e=>setNetwork(e.target.value)} style={inputStyle}>{["ALL","MTN","MOOV","CELTIIS BJ","CORIS","BMO","MTN CI","MOOV CI","ORANGE CI","WAVE CI","DJAMO CI","MTN CG","MOOV TG","TOGOCOM TG","ORANGE SN","FREE SN","WAVE SN","MOOV BF","ORANGE BF"].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
        <label style={labelStyle}>Mode<select value={mode} onChange={e=>setMode(e.target.value as "direct"|"async")} style={inputStyle}><option value="direct">Direct (≤ 500 résultats)</option><option value="async">Asynchrone (gros volumes)</option></select></label>
        <button type="button" onClick={()=>void requestHistory()} disabled={busy} style={{ alignSelf: "end", border: 0, borderRadius: 9, padding: 12, background: "#5149ad", color: "#fff", fontWeight: 800 }}>{busy ? "Traitement…" : "Consulter FeexPay"}</button>
      </section>
      {message && <p role="status" style={{ padding: 12, borderRadius: 9, background: "#eef7f2", color: "#176b58", fontSize: 13 }}>{message}</p>}
      {error && <p role="alert" style={{ padding: 12, borderRadius: 9, background: "#fff0ee", color: "#a33a2b", fontSize: 13 }}>{error}</p>}
      {requestId && <section style={{ marginTop: 16, padding: 16, background: "#fff", border: "1px solid #e2e5ed", borderRadius: 12 }}>
        <strong>Suivi de la demande asynchrone</strong><p style={{ fontSize: 12, color: "#667085" }}>Request ID : {requestId}</p>
        <button type="button" disabled={busy} onClick={()=>void checkRequest()} style={{ border: 0, borderRadius: 8, padding: 10, background: "#5149ad", color: "#fff", fontWeight: 700 }}>Vérifier le traitement</button>
      </section>}
      {txs.length > 0 && <section style={{ marginTop: 20, overflowX: "auto", background: "#fff", border: "1px solid #e2e5ed", borderRadius: 14 }}>
        <h2 style={{ fontSize: 18, padding: "16px 16px 0" }}>Résultats directs · {txs.length}</h2>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 850, fontSize: 12 }}>
          <thead><tr>{["Date","Référence","Type","Réseau","Téléphone","Montant","Statut","Motif"].map(x=><th key={x} style={{ textAlign: "left", padding: 11, borderBottom: "1px solid #e5e7eb", color: "#667085" }}>{x}</th>)}</tr></thead>
          <tbody>{txs.map((tx,i)=><tr key={tx.reference ?? i}>{[tx.date ? new Date(tx.date).toLocaleString("fr-FR") : "—",tx.reference ?? "—",tx.type ?? "—",tx.reseau ?? "—",tx.phone_number ?? "—",tx.amount === undefined ? "—" : new Intl.NumberFormat("fr-FR").format(tx.amount)+" FCFA",tx.status ?? "—",tx.reason ?? "—"].map((v,j)=><td key={j} style={{ padding: 11, borderBottom: "1px solid #eef0f4" }}>{v}</td>)}</tr>)}</tbody>
        </table>
      </section>}
      <section style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: 18 }}>Historiques asynchrones reçus</h2>
        {histories.length === 0 ? <p style={{ color: "#667085", fontSize: 13 }}>Aucun résultat asynchrone reçu par webhook.</p> : <div style={{ display: "grid", gap: 10 }}>
          {histories.map(h=><article key={h.requestId} style={{ background: "#fff", border: "1px solid #e2e5ed", borderRadius: 12, padding: 15 }}>
            <strong>{h.requestId}</strong><p style={{ color: "#667085", fontSize: 12 }}>Statut {h.status} · {h.rowCount} lignes · {new Date(h.date).toLocaleString("fr-FR")}</p>
            {h.expiresAt && <p style={{ fontSize: 11, color: "#8a5a00" }}>Résultat temporaire jusqu’au {new Date(h.expiresAt).toLocaleString("fr-FR")}</p>}
            {h.resultUrl && h.resultUrl.startsWith("https://storage.feexpay.me/") && <a href={h.resultUrl} target="_blank" rel="noreferrer">Télécharger le JSON avant expiration ↗</a>}
            {h.data.length > 0 && <p style={{ fontSize: 12, color: "#667085" }}>Le webhook contient {h.data.length} transaction(s) directement dans son payload.</p>}
          </article>)}
        </div>}
      </section>
    </div>
  </main>;
}
