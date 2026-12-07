import { describe, expect, it } from "vitest";
import { buildFactoryScope } from "./plan-scope";

describe("buildFactoryScope", () => {
  it("maps validated evidence and preserves its complete provenance", () => {
    const scope = buildFactoryScope([{
      status: "validated",
      dimension: "feature",
      value: "Les clients peuvent commander et suivre leurs commandes.",
      sourceQuote: "Je veux que les clients commandent.",
      sourceMessageId: "message-1",
    }]);

    expect(scope).toHaveLength(1);
    expect(scope[0]).toMatchObject({
      id: "scope-1",
      title: expect.stringContaining("feature:"),
      description: "Les clients peuvent commander et suivre leurs commandes.",
      dimension: "feature",
      value: "Les clients peuvent commander et suivre leurs commandes.",
      sourceQuote: "Je veux que les clients commandent.",
      sourceMessageId: "message-1",
      evidenceItems: [{
        id: "evidence-1",
        value: "Les clients peuvent commander et suivre leurs commandes.",
        sourceQuote: "Je veux que les clients commandent.",
        sourceMessageId: "message-1",
      }],
    });
  });

  it("ignores unvalidated or empty evidence and preserves repeated validated statements", () => {
    const scope = buildFactoryScope([
      { status: "draft", dimension: "feature", value: "À valider" },
      { status: "validated", dimension: "feature", value: "   " },
      { status: "validated", dimension: "feature", value: "Commander" },
      { status: "validated", dimension: "feature", value: "Commander" },
    ]);

    expect(scope).toHaveLength(1);
    expect(scope[0].id).toBe("scope-1");
    expect(scope[0].evidenceItems).toHaveLength(2);
    expect(scope[0].evidenceItems.map((item) => item.value)).toEqual(["Commander", "Commander"]);
  });

  it("groups more than 30 validated statements without discarding any evidence", () => {
    const evidence = Array.from({ length: 35 }, (_, index) => ({
      status: "validated",
      dimension: "feature",
      value: "Fonctionnalité " + index,
    }));

    const scope = buildFactoryScope(evidence);
    expect(scope).toHaveLength(1);
    expect(scope[0].evidenceItems).toHaveLength(35);
    expect(scope[0].evidenceItems[34].value).toBe("Fonctionnalité 34");
  });

  it("fails closed instead of truncating when there are too many distinct dimensions", () => {
    const evidence = Array.from({ length: 31 }, (_, index) => ({
      status: "validated",
      dimension: "dimension_" + index,
      value: "Exigence " + index,
    }));

    expect(() => buildFactoryScope(evidence)).toThrow(/30 dimensions/i);
  });

  it("fails closed rather than truncating a long validated statement", () => {
    expect(() => buildFactoryScope([{
      status: "validated",
      dimension: "feature",
      value: "x".repeat(16_001),
    }])).toThrow(/conservation intégrale/i);
  });
});
