export type FactoryLaunchMode = "automatic" | "staff_required";

export interface FactoryHandoffInput {
  paymentConfirmed: boolean;
  requestLinkedToProjectOwner: boolean;
  planReadyAndDigestVerified: boolean;
  clientScopeApproved: boolean;
  adminReviewApproved: boolean;
  executionAuthorized: boolean;
  aiProcessingConsent: boolean;
  launchMode: FactoryLaunchMode;
  staffActionRequested: boolean;
  staffAuthorized: boolean;
  /**
   * Explicit authorization for the external execution budget.
   * This must be backed by a server-side policy/limit, never by a browser flag.
   */
  dispatchBudgetApproved: boolean;
}

export type FactoryHandoffResult =
  | { status: "awaiting_payment" }
  | { status: "needs_project_link" }
  | { status: "awaiting_plan" }
  | {
      status: "awaiting_authorization";
      missing: Array<
        "client_scope" | "admin_review" | "execution_authorization" | "ai_processing_consent"
      >;
    }
  | { status: "awaiting_staff"; mode: "staff_required" }
  | {
      status: "blocked";
      mode: "staff_required";
      reason: "staff_not_authorized";
    }
  | {
      status: "awaiting_cost_authorization";
      mode: FactoryLaunchMode;
    }
  | {
      status: "ready_to_dispatch";
      mode: FactoryLaunchMode;
    };

/**
 * Pure decision policy for a paid invoice -> factory handoff.
 *
 * This function performs no I/O and cannot dispatch a workflow. The caller
 * must obtain each boolean from trusted server-side/database evidence. In
 * particular, dispatchBudgetApproved must never be accepted from a client.
 */
export function evaluateFactoryHandoff(
  input: FactoryHandoffInput,
): FactoryHandoffResult {
  if (!input.paymentConfirmed) return { status: "awaiting_payment" };
  if (!input.requestLinkedToProjectOwner) return { status: "needs_project_link" };
  if (!input.planReadyAndDigestVerified) return { status: "awaiting_plan" };

  const missing: NonNullable<
    Extract<FactoryHandoffResult, { status: "awaiting_authorization" }>["missing"]
  > = [];
  if (!input.clientScopeApproved) missing.push("client_scope");
  if (!input.adminReviewApproved) missing.push("admin_review");
  if (!input.executionAuthorized) missing.push("execution_authorization");
  if (!input.aiProcessingConsent) missing.push("ai_processing_consent");

  if (missing.length > 0) {
    return { status: "awaiting_authorization", missing };
  }

  if (input.launchMode === "staff_required") {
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

  // A valid business approval is not permission to incur an unapproved
  // third-party execution cost. Both launch modes pass this final gate.
  if (!input.dispatchBudgetApproved) {
    return {
      status: "awaiting_cost_authorization",
      mode: input.launchMode,
    };
  }

  return { status: "ready_to_dispatch", mode: input.launchMode };
}
