import { describe, expect, it } from "vitest";
import { createRealizationProject, transitionRealizationProject } from "./realization-lifecycle";

const now = "2026-11-29T12:00:00.000Z";
const acceptedQuote = () => {
  const project = createRealizationProject({ id: "project-1", quoteValidUntil: "2026-12-14T12:00:00.000Z", paymentPlan: "milestone_payment" });
  return transitionRealizationProject(project, { type: "accept_quote" }, "client", now);
};

describe("MerKora realization lifecycle", () => {
  it("requires client quote acceptance and initial payment before work starts", () => {
    const project = acceptedQuote();
    expect(project.status).toBe("awaiting_payment");
    expect(() => transitionRealizationProject(project, { type: "start_work" }, "admin", now)).toThrow(/paiement initial/i);
    const paid = transitionRealizationProject(project, { type: "confirm_initial_payment" }, "admin", now);
    expect(paid.status).toBe("ready_to_start");
    expect(transitionRealizationProject(paid, { type: "start_work" }, "admin", now).status).toBe("in_progress");
  });

  it("does not let the AI or administrator impersonate client quote acceptance", () => {
    const project = createRealizationProject({ id: "project-2", quoteValidUntil: "2026-12-14T12:00:00.000Z", paymentPlan: "single_payment" });
    expect(() => transitionRealizationProject(project, { type: "accept_quote" }, "admin", now)).toThrow(/seul le client/i);
  });

  it("requires a new quote after the fifteen-day validity window has passed", () => {
    const project = createRealizationProject({ id: "project-3", quoteValidUntil: "2026-11-28T12:00:00.000Z", paymentPlan: "single_payment" });
    expect(() => transitionRealizationProject(project, { type: "accept_quote" }, "client", now)).toThrow(/expiré/i);
  });

  it("starts the thirty-day corrective warranty only after client acceptance of delivery", () => {
    const project = transitionRealizationProject(
      transitionRealizationProject(
        transitionRealizationProject(
          transitionRealizationProject(acceptedQuote(), { type: "confirm_initial_payment" }, "admin", now),
          { type: "start_work" }, "admin", now,
        ),
        { type: "submit_delivery" }, "admin", now,
      ),
      { type: "accept_delivery" }, "client", now,
    );
    expect(project.status).toBe("warranty");
    expect(project.warrantyEndsAt).toBe("2026-12-29T12:00:00.000Z");
    expect(() => transitionRealizationProject(project, { type: "close_warranty" }, "system", "2026-12-28T12:00:00.000Z")).toThrow(/30 jours/i);
  });

  it("preserves the project state when suspended and resumes the exact prior stage", () => {
    const project = acceptedQuote();
    const suspended = transitionRealizationProject(project, { type: "suspend" }, "admin", now);
    expect(suspended.status).toBe("suspended");
    const resumed = transitionRealizationProject(suspended, { type: "resume" }, "admin", now);
    expect(resumed.status).toBe("awaiting_payment");
    expect(resumed.suspendedFrom).toBeNull();
  });

  it("activates optional maintenance only after delivery or during the warranty period", () => {
    const project = transitionRealizationProject(
      transitionRealizationProject(
        transitionRealizationProject(
          transitionRealizationProject(acceptedQuote(), { type: "confirm_initial_payment" }, "admin", now),
          { type: "start_work" }, "admin", now,
        ),
        { type: "submit_delivery" }, "admin", now,
      ),
      { type: "accept_delivery" }, "client", now,
    );
    expect(transitionRealizationProject(project, { type: "activate_maintenance" }, "client", now))
      .toMatchObject({ status: "warranty", maintenanceActive: true });
  });

  it("does not verify a payment before the client has accepted the quote", () => {
    const project = createRealizationProject({ id: "project-prepay", quoteValidUntil: "2026-12-14T12:00:00.000Z", paymentPlan: "single_payment" });
    expect(() => transitionRealizationProject(project, { type: "confirm_initial_payment" }, "admin", now))
      .toThrow(/aucun paiement initial/i);
  });

});