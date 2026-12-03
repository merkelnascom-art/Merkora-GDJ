"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildScreenSevenVisualModel,
  type ScreenSevenPalette,
} from "@/lib/merkora-core/screen-seven-visual";
import { getWorkspacePermissionLabel, type WorkspacePlan } from "@/lib/merkora-core/screen-seven";
import type { SolutionProposal } from "@/lib/merkora-core/solution-proposal";

type PreviewDevice = "desktop" | "tablet" | "mobile";

type Props = {
  proposal: SolutionProposal;
  plan: WorkspacePlan;
  selectedRoleId: string;
  onSelectRole: (roleId: string) => void;
  palette: ScreenSevenPalette;
  onPaletteChange: (palette: ScreenSevenPalette) => void;
  device: PreviewDevice;
  onDeviceChange: (device: PreviewDevice) => void;
};

const palettes: Array<{ id: ScreenSevenPalette; label: string; color: string }> = [
  { id: "blue", label: "Bleu", color: "#3278ce" },
  { id: "violet", label: "Violet", color: "#7865dc" },
  { id: "emerald", label: "Émeraude", color: "#159477" },
  { id: "amber", label: "Ambre", color: "#c88322" },
  { id: "rose", label: "Rose", color: "#d94f91" },
  { id: "teal", label: "Turquoise", color: "#0e9aa7" },
  { id: "slate", label: "Ardoise", color: "#52657d" },
];

export function ScreenSevenVisualStudio({
  proposal, plan, selectedRoleId, onSelectRole, palette, onPaletteChange, device, onDeviceChange,
}: Props) {
  const model = useMemo(() => buildScreenSevenVisualModel(proposal, plan, palette), [proposal, plan, palette]);
  const [activeSectionId, setActiveSectionId] = useState("");
  const [demoMessage, setDemoMessage] = useState("");
  const [logoImage, setLogoImage] = useState("");
  const [heroImage, setHeroImage] = useState("");
  const [assetNotice, setAssetNotice] = useState("");
  const [generatedHero, setGeneratedHero] = useState("");
  const [isGeneratingHero, setIsGeneratingHero] = useState(false);
  const [paymentRequired, setPaymentRequired] = useState(false);
  const [billingRecoveryRequired, setBillingRecoveryRequired] = useState(false);
  const [walletPin, setWalletPin] = useState("");
  const [operationId, setOperationId] = useState("");

  useEffect(() => {
    try {
      setLogoImage(window.sessionStorage.getItem("merkora-v2-screen-seven-logo") ?? "");
      setHeroImage(window.sessionStorage.getItem("merkora-v2-screen-seven-hero-image") ?? "");
    } catch { /* Les imports restent utilisables sans stockage de session. */ }
  }, []);
  const activeSection = model.sections.find((item) => item.id === activeSectionId) ?? model.sections[0];
  const activeRole = model.roles.find((item) => item.id === selectedRoleId) ?? model.roles[0];
  const hasSidebar = model.navigationStyle === "sidebar" && device !== "mobile";
  const hasBottomTabs = model.navigationStyle === "bottom_tabs" || device === "mobile";
  const isGame = model.family === "gaming";

  function simulate(action: string) {
    setDemoMessage(`Simulation visuelle : « ${action} ». Aucune donnée réelle, aucun paiement et aucune opération externe ne sont déclenchés.`);
  }

  async function generateProjectVisual() {
    setIsGeneratingHero(true);
    const activeOperationId = operationId || globalThis.crypto.randomUUID();
    setOperationId(activeOperationId);
    setAssetNotice("MerKora vérifie ton quota de maquettes…");
    let billingRecoveryRequired = false;
    let providerDiagnostic = "";
    try {
      const response = await fetch("/api/visual-studio/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: proposal.projectId,
          operationId: activeOperationId,
          walletPin: paymentRequired ? walletPin : null,
          projectName: model.projectName,
          productType: model.productTypeLabel,
          projectContext: model.projectContext,
          visualPrompt: model.visualPrompt,
          visualMood: model.visualMood,
          palette,
          device,
        }),
      });
      const payload = await response.json() as { image?: string; error?: string; diagnostic?: string; billingRecoveryRequired?: boolean; paymentRequired?: boolean; priceXof?: number; amountGdj?: number; billing?: { included?: boolean; priceXof?: number; amountGdj?: number } };
      billingRecoveryRequired = payload.billingRecoveryRequired === true;
      providerDiagnostic = typeof payload.diagnostic === "string" ? payload.diagnostic : "";
      if (response.status === 402 && payload.paymentRequired) {
        setPaymentRequired(true);
        setAssetNotice("Quota atteint : génération supplémentaire à " + new Intl.NumberFormat("fr-FR").format(payload.priceXof ?? 500) + " FCFA (" + new Intl.NumberFormat("fr-FR").format(payload.amountGdj ?? 2000) + " GDJ). Saisis ton code portefeuille pour confirmer.");
        return;
      }
      if (!response.ok || !payload.image) throw new Error(payload.error || "La génération n'a pas abouti.");
      setGeneratedHero(payload.image);
      setHeroImage("");
      setPaymentRequired(false);
      setBillingRecoveryRequired(false);
      setWalletPin("");
      setOperationId("");
      setAssetNotice(payload.billing?.included ? "Visuel généré. Une maquette de ton quota d’abonnement a été utilisée." : "Visuel généré et débité : " + new Intl.NumberFormat("fr-FR").format(payload.billing?.priceXof ?? 0) + " FCFA.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Impossible de générer ce visuel pour le moment.";
      setAssetNotice(providerDiagnostic ? message + " Diagnostic fournisseur : " + providerDiagnostic : message);
      if (billingRecoveryRequired) {
        setOperationId(activeOperationId);
        setPaymentRequired(false);
        setBillingRecoveryRequired(true);
        setWalletPin("");
      } else if (!message.toLowerCase().includes("code portefeuille incorrect")) {
        setOperationId("");
        setPaymentRequired(false);
        setWalletPin("");
      }
    } finally {
      setIsGeneratingHero(false);
    }
  }

  function importVisualAsset(kind: "logo" | "hero", file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setAssetNotice("Format non accepté. Choisis une image PNG, JPG ou WebP.");
      return;
    }
    if (file.size > 1 * 1024 * 1024) {
      setAssetNotice("Cette image dépasse 1 Mo. Choisis une version plus légère.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      if (!value) return;
      if (kind === "logo") setLogoImage(value);
      else setHeroImage(value);
      try {
        window.sessionStorage.setItem(kind === "logo" ? "merkora-v2-screen-seven-logo" : "merkora-v2-screen-seven-hero-image", value);
        setAssetNotice(kind === "logo" ? "Logo importé et conservé dans cette session." : "Visuel principal importé et conservé dans cette session.");
      } catch {
        setAssetNotice("Image appliquée à l'aperçu, mais le navigateur n'a pas pu la conserver dans cette session.");
      }
    };
    reader.onerror = () => setAssetNotice("Impossible de lire cette image. Essaie un autre fichier.");
    reader.readAsDataURL(file);
  }

  return (
    <section className={`mk7-visual-studio mk7-palette-${palette}`} aria-labelledby="mk7-visual-title">
      <div className="mk7-studio-intro">
        <div><span className="mk-summary-kicker">MAQUETTE VISUELLE · STUDIO INTERACTIF</span><h2 id="mk7-visual-title">Voici à quoi ton produit pourrait ressembler.</h2><p>Cette proposition utilise le type de produit, les domaines, les fonctions retenues et les espaces définis dans ton dossier. Tu peux changer son apparence et l'explorer.</p></div>
        <span className="mk7-live-indicator"><i /> Aperçu personnalisé</span>
      </div>

      <div className="mk7-studio-toolbar">
        <div className="mk7-toolbar-group"><strong>Appareil</strong><div className="mk7-choice-row">
          {([{ id: "desktop", label: "Ordinateur", icon: "▣" }, { id: "tablet", label: "Tablette", icon: "▤" }, { id: "mobile", label: "Téléphone", icon: "▯" }] as const).map((item) => <button type="button" key={item.id} className={device === item.id ? "is-active" : ""} aria-pressed={device === item.id} onClick={() => onDeviceChange(item.id)}><span>{item.icon}</span>{item.label}</button>)}
        </div></div>
        <div className="mk7-toolbar-group"><strong>Palette de couleurs</strong><div className="mk7-palette-row">
          {palettes.map((item) => <button type="button" key={item.id} className={palette === item.id ? "is-active" : ""} aria-label={item.label} aria-pressed={palette === item.id} onClick={() => onPaletteChange(item.id)}><i style={{ background: item.color }} /><span>{item.label}</span></button>)}
        </div></div>
      </div>
      <div className="mk7-asset-toolbar">
        <strong>Images et identité</strong>
        <label className="mk7-upload-button">Importer un logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => importVisualAsset("logo", event.target.files?.[0])} /></label>
        <label className="mk7-upload-button">Importer un visuel principal<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => importVisualAsset("hero", event.target.files?.[0])} /></label>
        <button type="button" className="mk7-upload-button" onClick={generateProjectVisual} disabled={isGeneratingHero || billingRecoveryRequired || (paymentRequired && walletPin.length !== 6)}>{isGeneratingHero ? "Génération en cours…" : paymentRequired ? "Confirmer le paiement et générer" : "Générer un visuel avec l’IA"}</button>
        {paymentRequired && <label style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", color: "#35445a", fontSize: 10, fontWeight: 800 }}>Code portefeuille GDJ<input aria-label="Code portefeuille GDJ" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={walletPin} onChange={(event) => setWalletPin(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6 chiffres" style={{ position: "static", width: 88, height: 30, padding: "4px 7px", clip: "auto", clipPath: "none", border: "1px solid #d6dee7", borderRadius: 6, background: "#fff", color: "#172b46" }} /></label>}
        {assetNotice && <span role="status">{assetNotice}</span>}
      </div>

      <div className={`mk7-device-frame mk7-device-${device}`}>
        <div className="mk7-browser-bar"><span /><span /><span /><strong>{model.projectName.toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, "-")}.preview</strong><small>{model.productTypeLabel}</small></div>
        <div className="mk7-product-preview">
          <header className="mk7-product-header">
            <div className="mk7-product-brand"><span className="mk7-brand-logo">{logoImage ? <img src={logoImage} alt="" /> : model.projectName.split(/\\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? "").join("").toLocaleUpperCase("fr") || "M"}</span><strong>{model.projectName}</strong></div>
            {!hasSidebar && !hasBottomTabs && <nav className="mk7-top-navigation" aria-label="Navigation de la maquette">{model.sections.slice(0, 4).map((section) => <button type="button" key={section.id} className={activeSection?.id === section.id ? "is-active" : ""} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}>{section.title}</button>)}</nav>}
            <span className="mk7-user-chip">{activeRole?.label ?? "Profil de démonstration"}</span>
          </header>

          <div className={hasSidebar ? "mk7-product-body has-sidebar" : hasBottomTabs ? "mk7-product-body has-bottom-tabs" : "mk7-product-body"}>
            {hasSidebar && <aside className="mk7-product-sidebar"><span className="mk7-sidebar-heading">NAVIGATION</span>{model.sections.slice(0, 10).map((section, index) => <button type="button" key={section.id} className={activeSection?.id === section.id ? "is-active" : ""} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}><span>{String(index + 1).padStart(2, "0")}</span>{section.title}</button>)}<div className="mk7-sidebar-foot">{model.projectName}</div></aside>}

            <main className="mk7-product-main">
              <section className={isGame ? "mk7-hero is-game" : "mk7-hero"}>
                <div className="mk7-hero-copy"><span className="mk7-product-type">{model.productTypeLabel}{model.domainLabels.length ? " · " + model.domainLabels.join(" + ") : ""}</span><h3>{activeSection?.title ?? model.heroTitle}</h3><p>{activeSection?.description ?? model.heroDescription}</p><button type="button" onClick={() => simulate(model.heroAction)}>{model.heroAction}<span>→</span></button></div>
                <div className="mk7-hero-art" role="img" aria-label={model.visualMood}>{generatedHero || heroImage ? <img className="mk7-hero-photo" src={generatedHero || heroImage} alt="Visuel importé pour le projet" /> : <><span className="mk7-art-shape shape-a" /><span className="mk7-art-shape shape-b" /><b>{isGame ? "✦" : model.family === "education" ? "◎" : model.family === "commerce" ? "✿" : model.family === "health" ? "✚" : model.family === "finance" ? "↗" : "✧"}</b><small>{model.family === "hybrid" ? "EXPÉRIENCE HYBRIDE" : model.productTypeLabel.toLocaleUpperCase("fr")}</small></>}</div>
              </section>

              <div className="mk7-section-heading"><div><span>ESPACES ET FONCTIONNALITÉS</span><h4>Explorer le produit</h4></div><small>{model.sections.length} éléments dans la proposition</small></div>
              <div className="mk7-feature-grid">{model.sections.map((section, index) => <button type="button" key={section.id} className={activeSection?.id === section.id ? "mk7-feature-card is-active" : "mk7-feature-card"} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}><span className="mk7-feature-number">{String(index + 1).padStart(2, "0")}</span><strong>{section.title}</strong><p>{section.description}</p><span className={section.status === "accepted" ? "mk7-feature-status is-accepted" : "mk7-feature-status"}>{section.status === "accepted" ? "Retenu par le client" : section.status === "modified" ? "Modifié par le client" : "Proposition à confirmer"}</span></button>)}</div>

              <section className="mk7-role-preview"><div><span>ESPACE SÉLECTIONNÉ</span><h4>{activeRole?.label ?? "Espace utilisateur"}</h4><p>{activeRole?.description ?? "Espace de démonstration."}</p></div><div className="mk7-role-permissions"><strong>Accès proposés</strong>{(activeRole?.permissions ?? []).slice(0, 4).map((permission) => <span key={permission}>{getWorkspacePermissionLabel(permission)}</span>)}</div></section>
              {demoMessage && <p className="mk7-demo-feedback" role="status">{demoMessage}</p>}
              <footer className="mk7-product-footer"><span>{model.projectName} · Proposition MerKora</span><span>Prévisualisation interactive · données fictives</span></footer>
            </main>
            {hasBottomTabs && <nav className="mk7-bottom-tabs" aria-label="Navigation mobile">{model.sections.slice(0, 4).map((section, index) => <button type="button" key={section.id} className={activeSection?.id === section.id ? "is-active" : ""} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}><span>{["⌂", "◇", "▦", "○"][index]}</span>{section.title}</button>)}</nav>}
          </div>
        </div>
      </div>

      <div className="mk7-visual-guidance"><div><strong>Direction artistique</strong><p>{model.visualMood}</p><p>{model.brandingLabel}</p></div><div><strong>Ressources visuelles à préparer</strong>{model.assetBriefs.map((brief) => <p key={brief}>{brief}</p>)}</div></div>
      <div className="mk7-role-switcher"><strong>Explorer les espaces selon le profil</strong><div>{model.roles.map((role) => <button type="button" key={role.id} className={selectedRoleId === role.id ? "is-active" : ""} onClick={() => onSelectRole(role.id)}>{role.label}</button>)}</div></div>
      <p className="mk7-truth-note">{model.dataNotice} La navigation et les actions de cet aperçu sont simulées ; elles ne constituent pas encore l'application développée. Les images importées restent dans la session de ce navigateur et ne sont pas envoyées sur un serveur.</p>
    </section>
  );
}
