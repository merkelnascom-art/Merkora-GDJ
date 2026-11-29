import { describe, expect, it } from "vitest";
import { evaluateFactoryHandoff, type FactoryHandoffInput } from "./factory-handoff-orchestration";

const ready: FactoryHandoffInput = {
  paymentConfirmed: true,
  requestLinkedToProjectOwner: true,
  planReadyAndDigestVerified: true,
  clientScopeApproved: true,
  adminReviewApproved: true,
  executionAuthorized: true,
  aiProcessingConsent: true,
  launchMode: "automatic",
  staffActionRequested: false,
  staffAuthorized: false,
  dispatchBudgetApproved: true,
};

describe("evaluateFactoryHandoff", () => {
  it("allows automatic dispatch only when payment, exact approvals, consent, plan and budget are ready", () => {
    expect(evaluateFactoryHandoff(ready)).toEqual({
      status: "ready_to_dispatch",
      mode: "automatic",
    });
  });

  it("prepares a staff-required project but waits for an explicit staff action", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      launchMode: "staff_required",
    })).toEqual({
      status: "awaiting_staff",
      mode: "staff_required",
    });
  });

  it("allows staff dispatch only after an authorized staff action", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      launchMode: "staff_required",
      staffActionRequested: true,
      staffAuthorized: true,
    })).toEqual({
      status: "ready_to_dispatch",
      mode: "staff_required",
    });
  });

  it("blocks a staff launch requested by an unauthorized person", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      launchMode: "staff_required",
      staffActionRequested: true,
      staffAuthorized: false,
    })).toEqual({
      status: "blocked",
      mode: "staff_required",
      reason: "staff_not_authorized",
    });
  });

  it("does not create a factory handoff before payment is confirmed", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      paymentConfirmed: false,
    })).toEqual({ status: "awaiting_payment" });
  });

  it("waits for the project link and a verified plan", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      requestLinkedToProjectOwner: false,
    })).toEqual({ status: "needs_project_link" });
    expect(evaluateFactoryHandoff({
      ...ready,
      planReadyAndDigestVerified: false,
    })).toEqual({ status: "awaiting_plan" });
  });

  it("never substitutes payment for approvals or explicit AI-processing consent", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      clientScopeApproved: false,
      adminReviewApproved: false,
      executionAuthorized: false,
      aiProcessingConsent: false,
    })).toEqual({
      status: "awaiting_authorization",
      missing: ["client_scope", "admin_review", "execution_authorization", "ai_processing_consent"],
    });
  });

  it("keeps automatic dispatch on hold until the external execution budget is approved", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      dispatchBudgetApproved: false,
    })).toEqual({
      status: "awaiting_cost_authorization",
      mode: "automatic",
    });
  });

  it("also requires cost approval for a staff-triggered external Sandbox run", () => {
    expect(evaluateFactoryHandoff({
      ...ready,
      launchMode: "staff_required",
      staffActionRequested: true,
      staffAuthorized: true,
      dispatchBudgetApproved: false,
    })).toEqual({
      status: "awaiting_cost_authorization",
      mode: "staff_required",
    });
  });
});
