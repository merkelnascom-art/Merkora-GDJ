import { describe, expect, it } from "vitest";
import { buildFactoryScope } from "./plan-scope";

describe("buildFactoryScope", () => {
  it("maps validated evidence to the factory worker module contract and keeps provenance", () => {
    const scope = buildFactoryScope([{
      status: "validated",
      dimension: "feature",
      value: "Les clients peuvent commander et suivre leurs commandes.",
      sourceQuote: "Je veux que les clients commandent.",
      sourceMessageId: "message-1",
    }]);

    expect(scope).toHaveLength(1);
    expect(scope[0]).toMatchObject({
      id: "feature-1",
      title: expect.stringContaining("feature:"),
      description: "Les clients peuvent commander et suivre leurs commandes.",
      dimension: "feature",
      value: "Les clients peuvent commander et suivre leurs commandes.",
      sourceQuote: "Je veux que les clients commandent.",
      sourceMessageId: "message-1",
    });
  });

  it("ignores unvalidated or empty evidence and deduplicates repeated facts", () => {
    const scope = buildFactoryScope([
      { status: "draft", dimension: "feature", value: "À valider" },
      { status: "validated", dimension: "feature", value: "   " },
      { status: "validated", dimension: "feature", value: "Commander" },
      { status: "validated", dimension: "feature", value: "Commander" },
    ]);

    expect(scope).toHaveLength(1);
    expect(scope[0].id).toBe("feature-1");
  });

  it("caps the worker scope at 30 modules", () => {
    const evidence = Array.from({ length: 35 }, (_, index) => ({
      status: "validated",
      dimension: "feature",
      value: "Fonctionnalité " + index,
    }));

    expect(buildFactoryScope(evidence)).toHaveLength(30);
  });
});
