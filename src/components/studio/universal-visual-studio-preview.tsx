"use client";

import { useMemo, useState } from "react";
import type { Project } from "@/lib/project-types";
import type { MockupConfig, MockupModel } from "@/lib/mockup-studio";
import { buildUniversalVisualStudioSpec } from "@/lib/universal-visual-studio";

type Props = {
  project: Project;
  model: MockupModel;
  config: MockupConfig;
  onFormatChange: (format: MockupConfig["format"]) => void;
  onPaletteChange: (palette: MockupConfig["palette"]) => void;
};

export function UniversalVisualStudioPreview({ project, model, config, onFormatChange, onPaletteChange }: Props) {
  const spec = useMemo(() => buildUniversalVisualStudioSpec(project), [project]);
  const sections = useMemo(() => {
    const seen = new Set<string>();
    return [
      ...spec.sections,
      ...model.visibleModules.map((item) => ({ ...item, source: "merKora_structure" as const })),
    ].filter((item) => {
      const key = item.title.trim().toLocaleLowerCase("fr");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 12);
  }, [spec.sections, model.visibleModules]);
  const [activeSectionId, setActiveSectionId] = useState(sections[0]?.id ?? "");
  const [demoMessage, setDemoMessage] = useState("");
  const activeSection = sections.find((item) => item.id === activeSectionId) ?? sections[0];
  const isMobile = config.format === "mobile";
  const isGame = spec.navigationStyle === "immersive";
  const isSidebar = spec.navigationStyle === "sidebar" || config.format === "dashboard";
  const actionLabel = /commande|catalogue|panier/i.test(spec.primaryAction) ? "Explorer les produits" :
    /test|parcours|orientation/i.test(spec.primaryAction) ? "Commencer un test" :
    /jouer|aventure/i.test(spec.primaryAction) ? "Lancer une partie" : spec.primaryAction;

  function simulateAction(action: string) {
    setDemoMessage(`Simulation de démonstration : « ${action} ». Aucun paiement, envoi ou traitement réel n'est déclenché.`);
  }

  const preview = (
    <div className={`mk-visual-product mk-family-${spec.family} mk-palette-${config.palette}`} data-family={spec.family}>
      <header className="mk-visual-product-header">
        <div className="mk-visual-brand">
          <span className="mk-visual-brand-mark">{spec.projectTitle.trim().split(/\\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? "").join("").toLocaleUpperCase("fr") || "M"}</span>
          <strong>{spec.projectTitle}</strong>
        </div>
        {!isSidebar && <nav className="mk-visual-topnav" aria-label="Navigation de la maquette">
          {sections.slice(0, 4).map((section) => <button type="button" key={section.id} aria-pressed={activeSection?.id === section.id} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}>{section.title}</button>)}
        </nav>}
        <button type="button" className="mk-visual-profile" onClick={() => simulateAction("Ouverture du profil de démonstration")}>Profil démo</button>
      </header>

      <div className={isSidebar ? "mk-visual-product-body has-sidebar" : "mk-visual-product-body"}>
        {isSidebar && <aside className="mk-visual-sidebar" aria-label="Espaces de la maquette">
          <span className="mk-visual-sidebar-label">ESPACES</span>
          {sections.map((section, index) => <button type="button" key={section.id} className={activeSection?.id === section.id ? "is-active" : ""} aria-current={activeSection?.id === section.id ? "page" : undefined} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}><span>{String(index + 1).padStart(2, "0")}</span>{section.title}</button>)}
          <div className="mk-visual-sidebar-foot">Profil de démonstration</div>
        </aside>}

        <main className="mk-visual-main">
          <section className="mk-visual-hero">
            <div className="mk-visual-hero-copy">
              <span className="mk-visual-eyebrow">{spec.familyLabel}</span>
              <h2>{activeSection?.title ?? spec.heroTitle}</h2>
              <p>{activeSection?.description ?? spec.heroDescription}</p>
              <button type="button" className="mk-visual-primary-action" onClick={() => simulateAction(actionLabel)}>{actionLabel}<span aria-hidden="true">→</span></button>
            </div>
            <div className="mk-visual-art" aria-label={`Direction visuelle : ${spec.visualMood}`} role="img">
              <span className="mk-visual-art-orbit orbit-one" />
              <span className="mk-visual-art-orbit orbit-two" />
              <span className="mk-visual-art-symbol">{isGame ? "✦" : spec.family === "education" ? "◎" : spec.family === "commerce" ? "✿" : spec.family === "health" ? "✚" : spec.family === "finance" ? "↗" : "✧"}</span>
              <span className="mk-visual-art-caption">{spec.familyLabel}</span>
            </div>
          </section>

          <div className="mk-visual-content-heading">
            <div><span>VOTRE PRODUIT</span><h3>{isGame ? "Explorez votre univers" : "Les espaces à découvrir"}</h3></div>
            <span>{sections.length} espaces proposés</span>
          </div>

          <div className="mk-visual-section-grid">
            {sections.map((section, index) => <button type="button" key={section.id} className={activeSection?.id === section.id ? "mk-visual-section-card is-active" : "mk-visual-section-card"} onClick={() => { setActiveSectionId(section.id); setDemoMessage(""); }}>
              <span className="mk-visual-section-number">{String(index + 1).padStart(2, "0")}</span>
              <strong>{section.title}</strong>
              <small>{section.description}</small>
              <span className="mk-visual-section-arrow">↗</span>
            </button>)}
          </div>

          <section className="mk-visual-detail-panel">
            <div><span className="mk-visual-eyebrow">APERÇU INTERACTIF</span><h3>{activeSection?.title ?? "Parcours principal"}</h3><p>{activeSection?.description ?? spec.dataNotice}</p></div>
            <div className="mk-visual-demo-actions">
              <button type="button" onClick={() => simulateAction(`Ouverture de « ${activeSection?.title ?? "Parcours principal"} »`)}>Ouvrir cet espace</button>
              <button type="button" className="is-secondary" onClick={() => simulateAction(`Action principale dans « ${activeSection?.title ?? "Parcours principal"} »`)}>Tester une action</button>
            </div>
          </section>
          {demoMessage && <p className="mk-visual-demo-feedback" role="status">{demoMessage}</p>}
          <footer className="mk-visual-product-footer"><span>Maquette personnalisée par MerKora</span><span>Contenus et interactions de démonstration</span></footer>
        </main>
      </div>
    </div>
  );

  return (
    <section className="mk-universal-visual-studio" aria-label="Studio visuel universel MerKora">
      <div className="mk-universal-studio-toolbar">
        <div><span className="mk-visual-studio-kicker">STUDIO DE CONCEPTION · ÉCRAN 07</span><h3>Découvrez votre futur produit</h3><p>Une proposition construite à partir de votre dossier, de vos choix et des fonctionnalités retenues.</p></div>
        <span className="mk-visual-status"><i /> Maquette personnalisée</span>
      </div>
      <div className="mk-universal-studio-workspace">
        <aside className="mk-universal-studio-controls" aria-label="Personnaliser l'aperçu">
          <div className="mk-universal-control-group">
            <strong>Appareil</strong>
            <div className="mk-visual-device-options">
              {([{ value: "website", label: "Ordinateur", icon: "▣" }, { value: "mobile", label: "Téléphone", icon: "▯" }, { value: "dashboard", label: "Tableau", icon: "▤" }] as const).map((item) => <button key={item.value} type="button" className={config.format === item.value ? "is-selected" : ""} aria-pressed={config.format === item.value} onClick={() => onFormatChange(item.value)}><span>{item.icon}</span>{item.label}</button>)}
            </div>
          </div>
          <div className="mk-universal-control-group">
            <strong>Identité visuelle</strong>
            <p>Direction proposée : {spec.visualMood}</p>
            <div className="mk-visual-palette-options">
              {([{ value: "violet", label: "Violet", color: "#7865dc" }, { value: "blue", label: "Bleu", color: "#3278ce" }, { value: "emerald", label: "Émeraude", color: "#159477" }, { value: "amber", label: "Ambre", color: "#c88322" }] as const).map((item) => <button key={item.value} type="button" className={config.palette === item.value ? "is-selected" : ""} aria-pressed={config.palette === item.value} onClick={() => onPaletteChange(item.value)}><i style={{ background: item.color }} />{item.label}</button>)}
            </div>
          </div>
          <div className="mk-universal-control-group">
            <strong>Publics et espaces proposés</strong>
            {spec.roles.map((role) => <div className="mk-visual-role" key={role.label}><span>{role.label}</span><small>À confirmer · proposition MerKora</small></div>)}
          </div>
          <div className="mk-universal-control-group">
            <strong>Direction des visuels</strong>
            {spec.assetBriefs.map((brief) => <p className="mk-visual-asset-brief" key={brief}>{brief}</p>)}
          </div>
          <p className="mk-visual-data-notice">{spec.dataNotice}</p>
        </aside>
        <div className={isMobile ? "mk-universal-studio-preview is-mobile" : "mk-universal-studio-preview"}>
          <div className="mk-visual-preview-topline"><span><i /> Aperçu en direct</span><span>{config.format === "mobile" ? "Vue téléphone" : config.format === "dashboard" ? "Vue tableau de bord" : "Vue ordinateur"}</span></div>
          {isMobile ? <div className="mk-visual-phone-shell"><div className="mk-visual-phone-notch" />{preview}</div> : preview}
          <p className="mk-visual-preview-disclaimer">Simulation interactive : les boutons et la navigation permettent d'explorer la proposition. Aucun paiement, message, rendez-vous ou traitement métier réel n'est exécuté. {spec.dataNotice}</p>
        </div>
      </div>
    </section>
  );
}
