export type OrganizationRole =
  | "owner"
  | "admin"
  | "department_manager"
  | "project_manager"
  | "collaborator"
  | "auditor"
  | "external_partner";

export type OrganizationMemberStatus = "active" | "suspended" | "revoked";
export type ResourceSensitivity = "standard" | "financial" | "private";

export type OrganizationMembership = {
  organizationId: string;
  userId: string;
  role: OrganizationRole;
  status: OrganizationMemberStatus;
  permissions: readonly string[];
  departmentIds: readonly string[];
  workspaceIds: readonly string[];
  projectIds: readonly string[];
};

export type OrganizationResource = {
  organizationId: string;
  ownerUserId?: string | null;
  departmentId?: string | null;
  workspaceId?: string | null;
  projectId?: string | null;
  sensitivity: ResourceSensitivity;
};

const rolePermissions: Record<OrganizationRole, readonly string[]> = {
  owner: ["*"],
  admin: ["manage_members", "manage_roles", "manage_projects", "manage_workspaces", "view_audit", "manage_settings"],
  department_manager: ["view_department", "manage_department_members", "manage_department_projects", "view_department_reports"],
  project_manager: ["view_project", "manage_project_tasks", "manage_project_documents", "submit_project_delivery"],
  collaborator: ["view_assigned_work", "update_assigned_work", "upload_project_documents"],
  auditor: ["view_audit", "view_project", "view_financial_reports"],
  external_partner: ["view_shared_project", "upload_shared_deliverables"],
};

export function getDefaultOrganizationPermissions(role: OrganizationRole): readonly string[] {
  return [...rolePermissions[role]];
}

function isWithinScope(
  allowedIds: readonly string[],
  resourceId: string | null | undefined,
  broadRole: boolean,
): boolean {
  if (!resourceId) return true;
  if (allowedIds.includes(resourceId)) return true;
  return broadRole && allowedIds.length === 0;
}

/**
 * Server-side authorization predicate. UI visibility must never replace this check.
 * Membership must be loaded from the authenticated organization context, not request body.
 */
export function canPerformOrganizationAction(input: {
  membership: OrganizationMembership;
  resource: OrganizationResource;
  permission: string;
  actorUserId: string;
}): boolean {
  const { membership, resource, permission, actorUserId } = input;
  if (membership.status !== "active" || !actorUserId || membership.userId !== actorUserId) return false;
  if (!membership.organizationId || membership.organizationId !== resource.organizationId) return false;

  const owner = membership.role === "owner";
  const broadRole = owner || membership.role === "admin";
  if (!membership.permissions.includes("*") && !membership.permissions.includes(permission)) return false;

  if (resource.sensitivity === "private" && resource.ownerUserId !== actorUserId &&
    !membership.permissions.includes("read_private_messages")) return false;
  if (resource.sensitivity === "financial" &&
    !membership.permissions.includes("*") &&
    !membership.permissions.includes("view_finance") &&
    !membership.permissions.includes("manage_finance") &&
    !membership.permissions.includes(permission)) return false;

  if (!isWithinScope(membership.departmentIds, resource.departmentId, broadRole)) return false;
  if (!isWithinScope(membership.workspaceIds, resource.workspaceId, broadRole)) return false;
  if (!isWithinScope(membership.projectIds, resource.projectId, broadRole)) return false;
  return true;
}

export function canInviteOrganizationMember(input: {
  currentMemberCount: number;
  includedSeatLimit: number;
  additionalSeatsPurchased: number;
  actorRole: OrganizationRole;
}): boolean {
  if (input.actorRole !== "owner" && input.actorRole !== "admin") return false;
  for (const value of [input.currentMemberCount, input.includedSeatLimit, input.additionalSeatsPurchased]) {
    if (!Number.isSafeInteger(value) || value < 0) return false;
  }
  return input.currentMemberCount < input.includedSeatLimit + input.additionalSeatsPurchased;
}
