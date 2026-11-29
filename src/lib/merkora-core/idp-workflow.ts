export type IdpRequestStatus =
  | "submitted"
  | "triage"
  | "assigned"
  | "in_progress"
  | "waiting_client"
  | "ready_for_validation"
  | "changes_requested"
  | "validated"
  | "quoted"
  | "closed"
  | "cancelled";

export type IdpMessageVisibility = "client" | "internal";
export type IdpRole = "client" | "collaborator" | "designer" | "developer" | "admin" | "superadmin";

export interface IdpActor {
  userId: string;
  role: IdpRole;
}

export interface IdpRequestAccess {
  clientUserId: string;
  assignedTo: string | null;
}

const ADMIN_ROLES: ReadonlySet<IdpRole> = new Set(["admin", "superadmin"]);
const STAFF_ROLES: ReadonlySet<IdpRole> = new Set(["designer", "developer"]);

const ALLOWED_TRANSITIONS: Readonly<Record<IdpRequestStatus, readonly IdpRequestStatus[]>> = {
  submitted: ["triage", "cancelled"],
  triage: ["in_progress", "cancelled"],
  assigned: ["in_progress", "waiting_client", "cancelled"],
  in_progress: ["waiting_client", "ready_for_validation", "cancelled"],
  waiting_client: ["in_progress", "cancelled"],
  ready_for_validation: ["validated", "changes_requested", "waiting_client"],
  changes_requested: ["in_progress"],
  validated: ["quoted", "closed"],
  quoted: ["closed"],
  closed: [],
  cancelled: [],
};

const STAFF_TRANSITIONS: Readonly<Partial<Record<IdpRequestStatus, readonly IdpRequestStatus[]>>> = {
  assigned: ["in_progress", "waiting_client"],
  in_progress: ["waiting_client", "ready_for_validation"],
  waiting_client: ["in_progress"],
  changes_requested: ["in_progress"],
};

/** Owners, assigned counselors and administrators may view a request. */
export function canViewIdpRequest(actor: IdpActor, request: IdpRequestAccess): boolean {
  if (ADMIN_ROLES.has(actor.role)) return true;
  if (actor.role === "client" && actor.userId === request.clientUserId) return true;
  return STAFF_ROLES.has(actor.role) && actor.userId === request.assignedTo;
}

/** Clients can write only client-visible messages; assigned staff can also write internal notes. */
export function canSendIdpMessage(
  actor: IdpActor,
  request: IdpRequestAccess,
  visibility: IdpMessageVisibility,
): boolean {
  if (ADMIN_ROLES.has(actor.role)) return true;
  if (actor.role === "client") {
    return actor.userId === request.clientUserId && visibility === "client";
  }
  return STAFF_ROLES.has(actor.role) && actor.userId === request.assignedTo;
}

/**
 * Checks the proposed first-release state machine. Client approval is reserved
 * for the client owner; staff can prepare a version but cannot approve it.
 */
export function canTransitionIdpStatus(
  actor: IdpActor,
  request: IdpRequestAccess,
  from: IdpRequestStatus,
  to: IdpRequestStatus,
): boolean {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) return false;

  if (ADMIN_ROLES.has(actor.role)) {
    if ((to === "in_progress" || to === "waiting_client") && request.assignedTo === null) return false;
    return true;
  }

  if (actor.role === "client") {
    return actor.userId === request.clientUserId
      && from === "ready_for_validation"
      && (to === "validated" || to === "changes_requested" || to === "waiting_client");
  }

  if (!STAFF_ROLES.has(actor.role) || actor.userId !== request.assignedTo) return false;
  return STAFF_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Returns the next immutable dossier version and rejects corrupted histories. */
export function nextIdpDossierVersion(existingVersions: readonly number[]): number {
  const unique = new Set<number>();
  for (const version of existingVersions) {
    if (!Number.isSafeInteger(version) || version < 1 || unique.has(version)) {
      throw new Error("Les versions IDP existantes doivent être des entiers positifs.");
    }
    unique.add(version);
  }

  const next = Math.max(0, ...existingVersions) + 1;
  if (!Number.isSafeInteger(next)) {
    throw new Error("Les versions IDP existantes doivent être des entiers positifs.");
  }
  return next;
}
