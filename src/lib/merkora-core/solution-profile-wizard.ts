import type { SolutionProductTypeId } from "./solution-catalog";

export interface SolutionProfileAnswers {
  projectName: string;
  productTypeId: SolutionProductTypeId | "";
}

export const SOLUTION_PROFILE_QUESTIONS = [
  {
    title: "Comment s'appelle ton projet ?",
    description: "Tu peux garder le nom déjà proposé ou le modifier.",
  },
  {
    title: "Quel type de produit veux-tu créer ?",
    description: "Un site, une plateforme et une application mobile n'ont pas la même structure.",
  },
  {
    title: "Dans quel(s) domaine(s) sera-t-il utilisé ?",
    description: "Tu peux choisir plusieurs domaines pour créer une solution hybride. Tu peux aussi passer cette question.",
  },
  {
    title: "Comment souhaites-tu naviguer dans le produit ?",
    description: "MerKora propose un choix adapté au produit. Tu pourras le modifier plus tard.",
  },
  {
    title: "Quelle identité visuelle souhaites-tu ?",
    description: "Tu pourras créer un logo, utiliser celui que tu as déjà ou décider plus tard.",
  },
] as const;

export function suggestProjectName(dossier: { items: Array<{ dimension: string; value: string }> }): string {
  const isShortLabel = (raw: string) => {
    const value = raw.replace(/\s+/g, " ").trim();
    return value.length >= 3 && value.length <= 80 &&
      !/[.!?;:\n]/.test(value) &&
      !/^(?:je veux|nous voulons|j'aimerais|j’aimerais|ce que je veux|mon objectif)\b/i.test(value);
  };
  const identity = dossier.items.find((item) =>
    (item.dimension === "project_identity" || item.dimension === "project_scope") && isShortLabel(item.value),
  );
  if (identity) return identity.value.replace(/\s+/g, " ").trim();
  const activity = dossier.items.find((item) => item.dimension === "activity" && isShortLabel(item.value));
  return activity?.value.replace(/\s+/g, " ").trim() ?? "Projet personnalisé";
}

export function canAdvanceSolutionProfileStep(
  step: number,
  answers: SolutionProfileAnswers,
): boolean {
  if (step === 0) {
    const name = answers.projectName.trim();
    return name.length >= 3 && name.length <= 80 &&
      !/[.!?;:\n]/.test(name) &&
      !/^(?:je veux|nous voulons|j'aimerais|j’aimerais|ce que je veux|mon objectif)\b/i.test(name);
  }
  if (step === 1) return Boolean(answers.productTypeId);
  return step >= 2 && step < SOLUTION_PROFILE_QUESTIONS.length;
}
