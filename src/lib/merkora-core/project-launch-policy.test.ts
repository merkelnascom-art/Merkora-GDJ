import { describe, expect, it } from "vitest";
import { evaluateProjectLaunch } from "./project-launch-policy";

describe("project launch policy", () => {
  const ready = {
    paymentConfirmed: true,
    consentGranted: true,
    planReady: true,
    requiredApprovalsSatisfied: true,
  };

  it("dispatches automatically when the project is configured for automatic launch and every prerequisite is satisfied", () => {
    expect(
      evaluateProjectLaunch({
        ...ready,
        mode: "automatic",
      }),
    ).toEqual({ status: "ready_to_dispatch", mode: "automatic" });
  });

  it("waits for an authorized staff action when the project requires personnel launch", () => {
    expect(
      evaluateProjectLaunch({
        ...ready,
        mode: "staff_required",
      }),
    ).toEqual({ status: "awaiting_staff", mode: "staff_required" });
  });

  it("allows personnel launch only after an authorized staff member confirms the action", () => {
    expect(
      evaluateProjectLaunch({
        ...ready,
        mode: "staff_required",
        staffActionRequested: true,
        staffAuthorized: true,
      }),
    ).toEqual({ status: "ready_to_dispatch", mode: "staff_required" });
  });

  it("blocks an unauthorized attempt to trigger a staff-required project", () => {
    expect(
      evaluateProjectLaunch({
        ...ready,
        mode: "staff_required",
        staffActionRequested: true,
        staffAuthorized: false,
      }),
    ).toEqual({
      status: "blocked",
      mode: "staff_required",
      reason: "staff_not_authorized",
    });
  });

  it("does not dispatch when payment has not been confirmed", () => {
    expect(
      evaluateProjectLaunch({
        ...ready,
        paymentConfirmed: false,
        mode: "automatic",
      }),
    ).toEqual({
      status: "awaiting_payment",
      mode: "automatic",
    });
  });

  it("does not bypass consent, plan readiness, or required approvals", () => {
    expect(
      evaluateProjectLaunch({
        ...ready,
        consentGranted: false,
        mode: "automatic",
      }),
    ).toEqual({
      status: "awaiting_authorization",
      mode: "automatic",
      missing: ["consent"],
    });

    expect(
      evaluateProjectLaunch({
        ...ready,
        planReady: false,
        requiredApprovalsSatisfied: false,
        mode: "automatic",
      }),
    ).toEqual({
      status: "awaiting_authorization",
      mode: "automatic",
      missing: ["plan", "approvals"],
    });
  });
});
