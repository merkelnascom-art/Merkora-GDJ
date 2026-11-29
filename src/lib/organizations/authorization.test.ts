import { describe, expect, it } from "vitest";
import { canInviteOrganizationMember, canPerformOrganizationAction, getDefaultOrganizationPermissions, type OrganizationMembership, type OrganizationResource } from "./authorization";

const member = (overrides: Partial<OrganizationMembership> = {}): OrganizationMembership => ({
  organizationId: "org-1", userId: "user-1", role: "collaborator", status: "active",
  permissions: ["view_assigned_work", "update_assigned_work"],
  departmentIds: ["dept-a"], workspaceIds: ["space-a"], projectIds: ["project-a"],
  ...overrides,
});
const resource = (overrides: Partial<OrganizationResource> = {}): OrganizationResource => ({
  organizationId: "org-1", sensitivity: "standard", departmentId: "dept-a",
  workspaceId: "space-a", projectId: "project-a", ...overrides,
});

describe("Organization access control", () => {
  it("requires an active membership belonging to the authenticated actor", () => {
    expect(canPerformOrganizationAction({ membership: member(), resource: resource(), permission: "view_assigned_work", actorUserId: "user-1" })).toBe(true);
    expect(canPerformOrganizationAction({ membership: member({ status: "suspended" }), resource: resource(), permission: "view_assigned_work", actorUserId: "user-1" })).toBe(false);
    expect(canPerformOrganizationAction({ membership: member(), resource: resource(), permission: "view_assigned_work", actorUserId: "user-2" })).toBe(false);
  });

  it("isolates organizations, departments, workspaces and projects", () => {
    expect(canPerformOrganizationAction({ membership: member(), resource: resource({ organizationId: "org-2" }), permission: "view_assigned_work", actorUserId: "user-1" })).toBe(false);
    expect(canPerformOrganizationAction({ membership: member(), resource: resource({ departmentId: "dept-b" }), permission: "view_assigned_work", actorUserId: "user-1" })).toBe(false);
    expect(canPerformOrganizationAction({ membership: member(), resource: resource({ projectId: "project-b" }), permission: "view_assigned_work", actorUserId: "user-1" })).toBe(false);
  });

  it("does not grant a collaborator permissions merely because an interface shows an action", () => {
    expect(canPerformOrganizationAction({ membership: member(), resource: resource(), permission: "delete_financial_record", actorUserId: "user-1" })).toBe(false);
  });

  it("does not let an owner or administrator read another person's private conversation by default", () => {
    const owner = member({ role: "owner", permissions: ["*"], departmentIds: [], workspaceIds: [], projectIds: [] });
    expect(canPerformOrganizationAction({ membership: owner, resource: resource({ sensitivity: "private", ownerUserId: "user-2" }), permission: "read_messages", actorUserId: "user-1" })).toBe(false);
    const explicitlyAuthorized = { ...owner, permissions: ["*", "read_private_messages"] };
    expect(canPerformOrganizationAction({ membership: explicitlyAuthorized, resource: resource({ sensitivity: "private", ownerUserId: "user-2" }), permission: "read_messages", actorUserId: "user-1" })).toBe(true);
  });

  it("requires explicit financial permissions for financial resources", () => {
    expect(canPerformOrganizationAction({ membership: member({ permissions: ["view_assigned_work"] }), resource: resource({ sensitivity: "financial" }), permission: "view_finance", actorUserId: "user-1" })).toBe(false);
    expect(canPerformOrganizationAction({ membership: member({ permissions: ["view_finance"] }), resource: resource({ sensitivity: "financial" }), permission: "view_finance", actorUserId: "user-1" })).toBe(true);
  });

  it("uses explicit seat limits and prevents over-inviting", () => {
    expect(canInviteOrganizationMember({ currentMemberCount: 4, includedSeatLimit: 5, additionalSeatsPurchased: 0, actorRole: "owner" })).toBe(true);
    expect(canInviteOrganizationMember({ currentMemberCount: 5, includedSeatLimit: 5, additionalSeatsPurchased: 0, actorRole: "owner" })).toBe(false);
    expect(canInviteOrganizationMember({ currentMemberCount: 5, includedSeatLimit: 5, additionalSeatsPurchased: 2, actorRole: "admin" })).toBe(true);
    expect(canInviteOrganizationMember({ currentMemberCount: 1, includedSeatLimit: 5, additionalSeatsPurchased: 0, actorRole: "collaborator" })).toBe(false);
  });

  it("provides least-privilege defaults by role", () => {
    expect(getDefaultOrganizationPermissions("collaborator")).toEqual(["view_assigned_work", "update_assigned_work", "upload_project_documents"]);
    expect(getDefaultOrganizationPermissions("auditor")).not.toContain("manage_finance");
  });
});
