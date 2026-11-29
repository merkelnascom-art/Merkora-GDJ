export type RealizationStatus =
  | "awaiting_quote_acceptance"
  | "awaiting_payment"
  | "ready_to_start"
  | "in_progress"
  | "awaiting_client_review"
  | "warranty"
  | "delivered"
  | "maintenance"
  | "suspended"
  | "cancelled";

export type RealizationActor = "client" | "admin" | "system";
export type PaymentPlan = "single_payment" | "milestone_payment";

export type RealizationProject = {
  id: string;
  status: RealizationStatus;
  quoteAcceptedAt: string | null;
  quoteValidUntil: string;
  paymentPlan: PaymentPlan;
  initialMilestonePaid: boolean;
  deliverySubmittedAt: string | null;
  clientAcceptedAt: string | null;
  warrantyEndsAt: string | null;
  maintenanceActive: boolean;
  suspendedFrom: Exclude<RealizationStatus, "suspended" | "cancelled"> | null;
  version: number;
};

export type RealizationAction =
  | { type: "accept_quote" }
  | { type: "confirm_initial_payment" }
  | { type: "start_work" }
  | { type: "submit_delivery" }
  | { type: "accept_delivery" }
  | { type: "close_warranty" }
  | { type: "activate_maintenance" }
  | { type: "suspend" }
  | { type: "resume" }
  | { type: "cancel" };

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();

export function transitionRealizationProject(
  project: RealizationProject,
  action: RealizationAction,
  actor: RealizationActor,
  now = new Date().toISOString(),
): RealizationProject {
  const fail = (message: string): never => { throw new Error(message); };
  const next = { ...project, version: project.version + 1 };

  if (!Number.isSafeInteger(project.version) || project.version < 1 || Number.isNaN(Date.parse(now))) {
    return fail("La version du projet ou la date de transition est invalide.");
  }

  switch (action.type) {
    case "accept_quote":
      if (actor !== "client") return fail("Seul le client peut accepter le devis.");
      if (project.status !== "awaiting_quote_acceptance") return fail("Le devis n'attend pas une acceptation.");
      if (Date.parse(now) > Date.parse(project.quoteValidUntil)) return fail("Le devis a expiré. Une nouvelle version doit être préparée.");
      next.quoteAcceptedAt = now;
      next.status = project.initialMilestonePaid ? "ready_to_start" : "awaiting_payment";
      return next;

    case "confirm_initial_payment":
      if (actor !== "admin" && actor !== "system") return fail("Le paiement doit être confirmé par un administrateur ou un système de paiement autorisé.");
      if (!["awaiting_payment", "awaiting_quote_acceptance"].includes(project.status)) return fail("Aucun paiement initial n'est attendu à cette étape.");
      next.initialMilestonePaid = true;
      if (project.quoteAcceptedAt) next.status = "ready_to_start";
      return next;

    case "start_work":
      if (actor !== "admin") return fail("Seul un administrateur autorisé peut démarrer la réalisation.");
      if (project.status !== "ready_to_start") return fail("Le projet ne peut pas démarrer avant acceptation du devis et validation du paiement initial.");
      next.status = "in_progress";
      return next;

    case "submit_delivery":
      if (actor !== "admin") return fail("Seul l'équipe de réalisation peut soumettre une livraison.");
      if (project.status !== "in_progress") return fail("Seul un projet en cours peut être soumis à réception.");
      next.status = "awaiting_client_review";
      next.deliverySubmittedAt = now;
      return next;

    case "accept_delivery":
      if (actor !== "client") return fail("Seul le client peut accepter la livraison.");
      if (project.status !== "awaiting_client_review" || !project.deliverySubmittedAt) return fail("Aucune livraison n'attend une réception client.");
      next.clientAcceptedAt = now;
      next.warrantyEndsAt = addDays(now, 30);
      next.status = "warranty";
      return next;

    case "close_warranty":
      if (actor !== "system" && actor !== "admin") return fail("La clôture de garantie est réservée au système ou à l'administrateur.");
      if (project.status !== "warranty" || !project.warrantyEndsAt || Date.parse(now) < Date.parse(project.warrantyEndsAt)) {
        return fail("La période de garantie corrective de 30 jours n'est pas terminée.");
      }
      next.status = project.maintenanceActive ? "maintenance" : "delivered";
      return next;

    case "activate_maintenance":
      if (actor !== "client" && actor !== "admin") return fail("L'activation de maintenance exige un accord client ou une action administrative autorisée.");
      if (!["warranty", "delivered"].includes(project.status)) return fail("La maintenance peut être activée après la livraison.");
      next.maintenanceActive = true;
      if (project.status === "delivered") next.status = "maintenance";
      return next;

    case "suspend":
      if (actor !== "admin") return fail("Seul un administrateur peut suspendre le projet.");
      if (["delivered", "cancelled", "suspended"].includes(project.status)) return fail("Ce projet ne peut pas être suspendu à cet état.");
      next.suspendedFrom = project.status as RealizationProject["suspendedFrom"];
      next.status = "suspended";
      return next;

    case "resume":
      if (actor !== "admin") return fail("Seul un administrateur peut reprendre le projet.");
      if (project.status !== "suspended" || !project.suspendedFrom) return fail("Aucun état antérieur de reprise n'est disponible.");
      next.status = project.suspendedFrom;
      next.suspendedFrom = null;
      return next;

    case "cancel":
      if (actor !== "admin" && actor !== "client") return fail("Seul le client ou un administrateur peut demander l'annulation.");
      if (["delivered", "cancelled"].includes(project.status)) return fail("Ce projet est déjà terminé ou annulé.");
      next.status = "cancelled";
      next.suspendedFrom = null;
      return next;
  }
}

export function createRealizationProject(input: {
  id: string;
  quoteValidUntil: string;
  paymentPlan: PaymentPlan;
}): RealizationProject {
  if (!input.id.trim() || Number.isNaN(Date.parse(input.quoteValidUntil))) {
    throw new Error("Un identifiant et une date de validité de devis sont nécessaires.");
  }
  return {
    id: input.id,
    status: "awaiting_quote_acceptance",
    quoteAcceptedAt: null,
    quoteValidUntil: input.quoteValidUntil,
    paymentPlan: input.paymentPlan,
    initialMilestonePaid: false,
    deliverySubmittedAt: null,
    clientAcceptedAt: null,
    warrantyEndsAt: null,
    maintenanceActive: false,
    suspendedFrom: null,
    version: 1,
  };
}
