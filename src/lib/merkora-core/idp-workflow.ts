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

export function canViewIdpRequest(actor: IdpActor, request: IdpRequestAccess): boolean {
  return false;
}

export function canSendIdpMessage(actor: IdpActor, request: IdpRequestAccess, visibility: IdpMessageVisibility): boolean {
  return false;
}

export function canTransitionIdpStatus(
  actor: IdpActor,
  request: IdpRequestAccess,
  from: IdpRequestStatus,
  to: IdpRequestStatus,
): boolean {
  return false;
}

export function nextIdpDossierVersion(existingVersions: readonly number[]): number {
  return 1;
}
