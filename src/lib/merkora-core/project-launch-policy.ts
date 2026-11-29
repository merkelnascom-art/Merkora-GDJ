export type ProjectLaunchMode = "automatic" | "staff_required";

export interface ProjectLaunchInput {
  mode: ProjectLaunchMode;
  paymentConfirmed: boolean;
  consentGranted: boolean;
  planReady: boolean;
  requiredApprovalsSatisfied: boolean;
  staffActionRequested?: boolean;
  staffAuthorized?: boolean;
}

export type ProjectLaunchEvaluation =
  | { status: "awaiting_payment"; mode: ProjectLaunchMode }
  | {
      status: "awaiting_authorization";
      mode: ProjectLaunchMode;
      missing: Array<"consent" | "plan" | "approvals">;
    }
  | { status: "awaiting_staff"; mode: "staff_required" }
  | {
      status: "blocked";
      mode: "staff_required";
      reason: "staff_not_authorized";
    }
  | { status: "ready_to_dispatch"; mode: ProjectLaunchMode };

/**
 * Decides whether a paid project may be dispatched to the factory.
 * Payment is necessary but never substitutes for consent, a ready plan,
 * required approvals, or an authorized staff action for staff-led projects.
 */
export function evaluateProjectLaunch(
  input: ProjectLaunchInput,
): ProjectLaunchEvaluation {
  if (!input.paymentConfirmed) {
    return { status: "awaiting_payment", mode: input.mode };
  }

  const missing: Array<"consent" | "plan" | "approvals"> = [];
  if (!input.consentGranted) missing.push("consent");
  if (!input.planReady) missing.push("plan");
  if (!input.requiredApprovalsSatisfied) missing.push("approvals");

  if (missing.length > 0) {
    return {
      status: "awaiting_authorization",
      mode: input.mode,
      missing,
    };
  }

  if (input.mode === "staff_required") {
    if (!input.staffActionRequested) {
      return { status: "awaiting_staff", mode: "staff_required" };
    }
    if (!input.staffAuthorized) {
      return {
        status: "blocked",
        mode: "staff_required",
        reason: "staff_not_authorized",
      };
    }
  }

  return { status: "ready_to_dispatch", mode: input.mode };
}
