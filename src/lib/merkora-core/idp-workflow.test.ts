import { describe, expect, it } from "vitest";
import {
  canSendIdpMessage,
  canTransitionIdpStatus,
  canViewIdpRequest,
  nextIdpDossierVersion,
  type IdpActor,
  type IdpRequestAccess,
} from "./idp-workflow";

const owner: IdpActor = { userId: "client-1", role: "client" };
const otherClient: IdpActor = { userId: "client-2", role: "client" };
const assignedDesigner: IdpActor = { userId: "designer-1", role: "designer" };
const otherDesigner: IdpActor = { userId: "designer-2", role: "designer" };
const admin: IdpActor = { userId: "admin-1", role: "superadmin" };
const request: IdpRequestAccess = { clientUserId: "client-1", assignedTo: "designer-1" };

describe("IDP access and workflow rules", () => {
  it("allows a client to view only their own request, regardless of their team role", () => {
    const staffOwner: IdpActor = { userId: "client-1", role: "designer" };
    expect(canViewIdpRequest(owner, request)).toBe(true);
    expect(canViewIdpRequest(staffOwner, request)).toBe(true);
    expect(canViewIdpRequest(otherClient, request)).toBe(false);
  });

  it("allows only the assigned staff member and administrators to view a staff request", () => {
    expect(canViewIdpRequest(assignedDesigner, request)).toBe(true);
    expect(canViewIdpRequest(otherDesigner, request)).toBe(false);
    expect(canViewIdpRequest(admin, request)).toBe(true);
  });

  it("allows request owners to send client-visible messages but never internal notes", () => {
    const staffOwner: IdpActor = { userId: "client-1", role: "designer" };
    expect(canSendIdpMessage(owner, request, "client")).toBe(true);
    expect(canSendIdpMessage(owner, request, "internal")).toBe(false);
    expect(canSendIdpMessage(staffOwner, request, "client")).toBe(true);
    expect(canSendIdpMessage(staffOwner, request, "internal")).toBe(false);
  });

  it("allows assigned staff and administrators to send internal or client-visible messages", () => {
    expect(canSendIdpMessage(assignedDesigner, request, "client")).toBe(true);
    expect(canSendIdpMessage(assignedDesigner, request, "internal")).toBe(true);
    expect(canSendIdpMessage(admin, request, "internal")).toBe(true);
    expect(canSendIdpMessage(otherDesigner, request, "internal")).toBe(false);
  });

  it("allows a client to validate or request changes only from a reviewable version", () => {
    expect(canTransitionIdpStatus(owner, request, "ready_for_validation", "validated")).toBe(true);
    expect(canTransitionIdpStatus(owner, request, "ready_for_validation", "changes_requested")).toBe(true);
    expect(canTransitionIdpStatus(owner, request, "submitted", "assigned")).toBe(false);
    expect(canTransitionIdpStatus(otherClient, request, "ready_for_validation", "validated")).toBe(false);
  });

  it("allows assigned staff to progress a request but not approve it for the client", () => {
    expect(canTransitionIdpStatus(assignedDesigner, request, "assigned", "in_progress")).toBe(true);
    expect(canTransitionIdpStatus(assignedDesigner, request, "in_progress", "ready_for_validation")).toBe(false);
    expect(canTransitionIdpStatus(admin, request, "in_progress", "ready_for_validation")).toBe(false);
    expect(canTransitionIdpStatus(assignedDesigner, request, "ready_for_validation", "validated")).toBe(false);
    expect(canTransitionIdpStatus(otherDesigner, request, "assigned", "in_progress")).toBe(false);
  });

  it("requires a counselor assignment before an administrator starts treatment", () => {
    const unassigned = { clientUserId: "client-1", assignedTo: null };
    expect(canTransitionIdpStatus(admin, unassigned, "submitted", "triage")).toBe(true);
    expect(canTransitionIdpStatus(admin, unassigned, "triage", "in_progress")).toBe(false);
    expect(canTransitionIdpStatus(admin, request, "triage", "in_progress")).toBe(true);
  });

  it("rejects transitions outside the proposed workflow", () => {
    expect(canTransitionIdpStatus(assignedDesigner, request, "closed", "in_progress")).toBe(false);
    expect(canTransitionIdpStatus(owner, request, "submitted", "quoted")).toBe(false);
    expect(canTransitionIdpStatus(admin, request, "submitted", "assigned")).toBe(false);
  });

  it("increments dossier versions without reusing an existing version", () => {
    expect(nextIdpDossierVersion([])).toBe(1);
    expect(nextIdpDossierVersion([1])).toBe(2);
    expect(nextIdpDossierVersion([1, 2, 4])).toBe(5);
    expect(() => nextIdpDossierVersion([1, 0])).toThrow("Les versions IDP existantes doivent être des entiers positifs.");
  });
});
