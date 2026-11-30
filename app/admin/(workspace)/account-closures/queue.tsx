"use client";

import { useState } from "react";

export type ClosureRequest = {
  id: string;
  user_id: string;
  user_email: string | null;
  reason: string;
  status: string;
  requested_at: string;
  resolved_at: string | null;
  admin_note: string;
};

const labels: Record<string, string> = {
  requested: "À examiner",
  reviewing: "En cours d'examen",
  approved: "Approuvée · traitement manuel restant",
  rejected: "Refusée",
  cancelled: "Annulée",
};

export function AccountClosureQueue({ initialRequests }: { initialRequests: ClosureRequest[] }) {
  const [requests, setRequests] = useState(initialRequests);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function update(id: string, status: "reviewing" | "approved" | "rejected") {
    setBusyId(id);
    setMessage("");
    try {
      const response = await fetch("/api/admin/account-closures", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, adminNote: notes[id] ?? "" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Mise à jour impossible.");
      setRequests(current => current.map(item => item.id === id ? result.request : item));
      setMessage("Demande mise à jour.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mise à jour impossible.");
    } finally { setBusyId(null); }
  }

  if (!requests.length) return <p style={{ padding: 20, background: "white", borderRadius: 14 }}>Aucune demande de fermeture enregistrée.</p>;

  return <section style={{ display: "grid", gap: 14 }}>
    {requests.map(request => {
      const open = request.status === "requested" || request.status === "reviewing";
      return <article key={request.id} style={{ padding: 20, background: "white", border: "1px solid #e2e8f0", borderRadius: 16, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <strong>{request.user_email || request.user_id}</strong>
          <span style={{ fontSize: 12, color: "#475569" }}>{labels[request.status] ?? request.status}</span>
        </div>
        <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>Reçue le {new Date(request.requested_at).toLocaleString()}</p>
        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{request.reason || "Aucun motif communiqué."}</p>
        {request.admin_note && <p style={{ margin: 0, color: "#475569", fontSize: 13 }}>Note précédente : {request.admin_note}</p>}
        {open && <>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>Note administrative
            <textarea rows={2} maxLength={1200} value={notes[request.id] ?? request.admin_note ?? ""}
              onChange={event => setNotes(current => ({ ...current, [request.id]: event.target.value }))}
              style={{ padding: 10, border: "1px solid #cbd5e1", borderRadius: 10 }} />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {request.status === "requested" && <button type="button" disabled={busyId === request.id} onClick={() => void update(request.id, "reviewing")}>Prendre en charge</button>}
            <button type="button" disabled={busyId === request.id} onClick={() => void update(request.id, "approved")}>Approuver la demande</button>
            <button type="button" disabled={busyId === request.id} onClick={() => void update(request.id, "rejected")}>Refuser</button>
          </div>
        </>}
      </article>;
    })}
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
