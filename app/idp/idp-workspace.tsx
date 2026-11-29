import { AccountWorkspaceNav } from "@/components/account/account-workspace-nav";
"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { browserDossierStorage, getLatestLocalDossier, type LocalDossier } from "../../src/lib/dossiers/local-dossiers";
import { persistDossierAndSync } from "../../src/lib/dossiers/save-and-sync";

type IdpPayload = {
  projectName: string;
  activity: string;
  difficulty: string;
  objective: string;
  support: string[];
  additionalNotes: string;
  stage: "draft";
};

const supportOptions = [
  "Clarifier mon besoin",
  "Étudier la faisabilité",
  "Concevoir la solution",
  "Préparer un devis",
  "Suivre la réalisation",
  "Échanger avec un conseiller",
];

const emptyPayload: IdpPayload = {
  projectName: "",
  activity: "",
  difficulty: "",
  objective: "",
  support: [],
  additionalNotes: "",
  stage: "draft",
};

export default function IdpWorkspace() {
  const [payload, setPayload] = useState<IdpPayload>(emptyPayload);
  const [dossierId, setDossierId] = useState(() => `idp-${Date.now()}`);
  const [status, setStatus] = useState("Tes réponses ne sont pas encore enregistrées.");
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const storage = browserDossierStorage();
    if (!storage) return;
    const existing = getLatestLocalDossier<IdpPayload>(storage, (item) => item.journey === "idp");
    if (!existing || !existing.payload || typeof existing.payload !== "object") return;
    setPayload({ ...emptyPayload, ...existing.payload, stage: "draft" });
    setDossierId(existing.id);
    setRestored(true);
    setStatus("Un dossier IDP local a été retrouvé sur cet appareil.");
  }, []);

  function update<K extends keyof IdpPayload>(key: K, value: IdpPayload[K]) {
    setPayload((current) => ({ ...current, [key]: value }));
  }

  function toggleSupport(option: string) {
    setPayload((current) => ({
      ...current,
      support: current.support.includes(option)
        ? current.support.filter((item) => item !== option)
        : [...current.support, option],
    }));
  }

  async function submitRequest() {
    if (!payload.projectName.trim() || !payload.activity.trim() || !payload.difficulty.trim()) {
      setStatus("Précise au minimum le nom du projet, ton activité et la difficulté rencontrée.");
      return;
    }
    const storage = browserDossierStorage();
    if (!storage) {
      setStatus("Le stockage local est indisponible. La demande n'a pas été transmise.");
      return;
    }
    setBusy(true);
    setStatus("Sauvegarde du dossier puis transmission sécurisée à l'équipe…");
    try {
      await persistDossierAndSync(storage, {
        id: dossierId,
        title: payload.projectName.trim(),
        journey: "idp",
        payload: { ...payload, stage: "draft" },
        version: 1,
        updatedAt: new Date().toISOString(),
      });
      const response = await fetch("/api/idp/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dossierId, ...payload }),
      });
      const result = await response.json().catch(() => null) as { request?: { id?: string }; error?: string } | null;
      if (!response.ok) {
        setStatus(result?.error ?? "La demande n'a pas été transmise. Ton dossier reste enregistré localement.");
      } else {
        setStatus(`Demande transmise à l'équipe MerKora. Référence : ${result?.request?.id ?? "confirmée"}.`);
      }
    } catch {
      setStatus("La transmission a échoué. Ton brouillon local reste disponible ; tu pourras réessayer.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!payload.projectName.trim() || !payload.activity.trim() || !payload.difficulty.trim()) {
      setStatus("Précise au minimum le nom du projet, ton activité et la difficulté rencontrée.");
      return;
    }
    const storage = browserDossierStorage();
    if (!storage) {
      setStatus("Le stockage de cet appareil est indisponible. Aucune sauvegarde n'a été confirmée.");
      return;
    }
    setBusy(true);
    setStatus("Enregistrement local en cours…");
    const dossier: LocalDossier<IdpPayload> = {
      id: dossierId,
      title: payload.projectName.trim(),
      journey: "idp",
      payload: { ...payload, stage: "draft" },
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    try {
      const result = await persistDossierAndSync(storage, dossier);
      if (result.sync.status === "synced" || result.sync.status === "unchanged") {
        setStatus("Dossier enregistré sur cet appareil et synchronisé sur ton compte.");
      } else if (result.sync.status === "unauthenticated") {
        setStatus("Dossier conservé sur cet appareil. Connecte-toi pour le synchroniser sur ton compte.");
      } else if (result.sync.status === "conflict") {
        setStatus("Dossier local conservé. Une autre version existe dans le cloud ; elle doit être rapprochée avant toute reprise.");
      } else {
        setStatus("Dossier local conservé. La synchronisation cloud est indisponible pour le moment.");
      }
    } catch {
      setStatus("La sauvegarde locale n'a pas pu être confirmée. Vérifie l'espace disponible sur ton appareil.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mk2-space-page">
      <header className="mk2-space-header">
        <Link className="mk2-brand" href="/"><span className="mk2-brand-mark">M</span><span><strong>MerKora GDJ</strong><small>IDP · ACCOMPAGNEMENT HUMAIN</small></span></Link>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}><Link className="mk2-space-back" href="/idp/suivi">Suivre mes demandes</Link><Link className="mk2-space-back" href="/">← Accueil MerKora GDJ</Link></div>
      </header>
      <section className="mk2-space-content"
      <AccountWorkspaceNav active="/idp" />
      <section className="mk2-space-content" style={{ maxWidth: 900 }}>
        <span className="mk2-space-kicker">PARCOURS INDÉPENDANT · CONSEILLER HUMAIN</span>
        <h1>MerKora GDJ <em>IDP</em></h1>
        <p className="mk2-space-lead">Présente ton projet avec tes propres mots. Tu peux avancer sans connaître les termes techniques : l'équipe pourra ensuite clarifier les besoins avec toi.</p>

        <section className="mk2-space-empty" style={{ textAlign: "left", marginTop: 26 }}>
          <h2>1. Présente ton projet</h2>
          <label style={fieldLabel}>Nom du projet
            <input style={fieldInput} value={payload.projectName} onChange={(event) => update("projectName", event.target.value)} placeholder="Ex. : plateforme de gestion d'un centre" />
          </label>
          <label style={fieldLabel}>Ton activité ou le contexte
            <textarea style={fieldInput} rows={3} value={payload.activity} onChange={(event) => update("activity", event.target.value)} placeholder="Que fais-tu ? Qui est concerné par ce projet ?" />
          </label>
          <label style={fieldLabel}>Quelle difficulté ou quel besoin veux-tu résoudre ?
            <textarea style={fieldInput} rows={4} value={payload.difficulty} onChange={(event) => update("difficulty", event.target.value)} placeholder="Explique librement la situation actuelle…" />
          </label>
          <label style={fieldLabel}>Quel résultat souhaites-tu obtenir ?
            <textarea style={fieldInput} rows={3} value={payload.objective} onChange={(event) => update("objective", event.target.value)} placeholder="À quoi reconnaîtras-tu que le projet a réussi ?" />
          </label>
        </section>

        <section className="mk2-space-empty" style={{ textAlign: "left", marginTop: 16 }}>
          <h2>2. Quel accompagnement souhaites-tu ?</h2>
          <p>Tu peux choisir plusieurs besoins. Ils pourront être précisés avec le conseiller.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            {supportOptions.map((option) => {
              const checked = payload.support.includes(option);
              return <label key={option} style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, border: checked ? "1px solid #398d77" : "1px solid #d7e1e4", borderRadius: 10, background: checked ? "#eef8f3" : "#fff", cursor: "pointer" }}>
                <input type="checkbox" checked={checked} onChange={() => toggleSupport(option)} />
                <span>{option}</span>
              </label>;
            })}
          </div>
          <label style={{ ...fieldLabel, marginTop: 20 }}>Autres précisions (facultatif)
            <textarea style={fieldInput} rows={3} value={payload.additionalNotes} onChange={(event) => update("additionalNotes", event.target.value)} placeholder="Budget envisagé, délai, documents disponibles, contraintes particulières…" />
          </label>
        </section>

        <section className="mk2-space-empty" style={{ textAlign: "left", marginTop: 16 }}>
          <h2>3. Enregistre ton dossier</h2>
          <p>La sauvegarde locale est prioritaire. Si tu es connecté et que le cloud est disponible, une copie sera synchronisée sur ton compte.</p>
          <p><strong>L'enregistrement conserve un brouillon personnel. Le bouton de transmission envoie séparément une demande à l'équipe, si ton compte et le service sont disponibles. Aucun conseiller n'est affecté automatiquement et aucun devis n'est créé.</strong></p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button type="button" onClick={save} disabled={busy} style={{ border: "1px solid #176b58", borderRadius: 10, padding: "13px 18px", background: "#fff", color: "#176b58", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? .7 : 1 }}>
              Enregistrer mon brouillon
            </button>
            <button type="button" onClick={submitRequest} disabled={busy} style={{ border: 0, borderRadius: 10, padding: "13px 18px", background: "#176b58", color: "#fff", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? .7 : 1 }}>
              {busy ? "Transmission…" : "Transmettre ma demande à MerKora"}
            </button>
          </div>
          <p role="status" aria-live="polite" style={{ marginTop: 14, color: "#42645d", fontSize: 13 }}>{status}</p>
          {restored && <p style={{ color: "#53736c", fontSize: 12 }}>Un brouillon précédent a été restauré.</p>}
        </section>
        <p style={{ marginTop: 20, color: "#71858b", fontSize: 12 }}>IDP reste indépendant de DRT et du Catalogue. Tes réponses ne sont pas transférées automatiquement vers un autre parcours.</p>
      </section>
    </main>
  );
}

const fieldLabel: CSSProperties = {
  display: "grid", gap: 8, marginTop: 18, color: "#244651", fontSize: 13, fontWeight: 700,
};

const fieldInput: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", padding: 12, border: "1px solid #cddadd",
  borderRadius: 9, background: "#fff", color: "#173b48", font: "inherit", lineHeight: 1.5,
};
