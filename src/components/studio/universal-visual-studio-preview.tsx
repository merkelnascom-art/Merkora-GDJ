"use client";

import { useMemo, useState } from "react";
import type { Project } from "@/lib/project-types";
import type { MockupConfig, MockupModel } from "@/lib/mockup-studio";
import { buildUniversalVisualStudioSpec } from "@/lib/universal-visual-studio";

type Props = {
  project: Project;
  model: MockupModel;
  config: MockupConfig;
};

export function UniversalVisualStudioPreview({ project, model, config }: Props) {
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
  const isSidebar = spec.navigationStyle === "sidebar" || config.format === "dashboard";
  const isGame = spec.navigationStyle === "immersive";
  const actionLabel = /commande|catalogue|panier/i.test(spec.primaryAction) ? "Explorer les produits" :
    /test|parcours|orientation/i.test(spec.primaryAction) ? "Commencer un test" :
    /jouer|aventure/i.test(spec.primaryAction) ? "Lancer une partie" : spec.primaryAction;

  function simulateAction(action: string) {
    setDemoMessage(`Simulation de démonstration : « ${action} ». Aucun paiement, envoi ou traitement réel n'est déclenché.`);
  }

  return (
    <div className={`mk-universal-visual-studio mk-family-${spec.family} mk-palette-${config.palette}`}>
      <div className="mk-visual-preview-topline"><span><i /> Aperçu personnalisé par MerKora</span><span>{config.format === "mobile" ? "Vue téléphone" : config.format === "dashboard" ? "Vue tableau de bord" : "Vue ordinateur"}</span></div>
      <div className={isMobile ? "mk-visual-phone-shell" : "mk-visual-browser-shell"}>
        {isMobile && <div className="mk-visual-phone-notch" />}
        <div className="mk-visual-product">
          <header className="mk-visual-product-header">
            <div className="mk-visual-brand">
              <span className="mk-visual-brand-mark">{spec.projectTitle.trim().split(/\\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? "").join("").toLocaleUpperCase("fr") || "M"}</span>
              <strong>{spec.projectTitle}</strong>
            </div>
            {!isSidebar && !isMobile && <nav className="mk-visual-topnav" aria-label="Navigation de la maquette">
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
              <section className={isGame ? "mk-visual-hero is-immersive" : "mk-visual-hero"}>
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
      </div>
      <p className="mk-visual-preview-disclaimer">Simulation interactive : les boutons et la navigation permettent d'explorer la proposition. Aucun paiement, message, rendez-vous ou traitement métier réel n'est exécuté. {spec.dataNotice}</p>
    </div>
  );
}
