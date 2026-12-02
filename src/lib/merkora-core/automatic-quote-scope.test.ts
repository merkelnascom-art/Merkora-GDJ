import { describe, expect, it } from "vitest";
import { buildAutomaticScopeItems } from "./automatic-quote-scope";
import { evaluateQuoteWithRegistry, type ManagedTariffRule } from "./tariff-registry";

const rules: ManagedTariffRule[] = [
  { id: "book-base", name: "Livre A", capabilityId: "book.base", domainIds: ["publishing"], unitPriceXof: 10000, billingMode: "fixed", unitLabel: "livre", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
  { id: "book-page", name: "Page", capabilityId: "book.page", domainIds: ["publishing"], unitPriceXof: 5, billingMode: "variable", unitLabel: "page", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
  { id: "book-title-page", name: "Page de titre", capabilityId: "book.title-page", domainIds: ["publishing"], unitPriceXof: 100, billingMode: "variable", unitLabel: "page de titre", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
];

describe("automatic quote scope", () => {
  it("turns validated product choices into tariff-linked quantities and calculates the book example", () => {
    const items = buildAutomaticScopeItems({
      domainIds: ["publishing"],
      components: [
        { id: "book", title: "Livre A", status: "accepted", pricing: { capabilityId: "book.base", quantity: 1 } },
        { id: "pages", title: "Pages", status: "accepted", pricing: { capabilityId: "book.page", quantity: 10 } },
        { id: "title-pages", title: "Pages de titre", status: "accepted", pricing: { capabilityId: "book.title-page", quantity: 10 } },
      ],
      tariffRules: rules,
    });

    const result = evaluateQuoteWithRegistry({
      quoteId: "book-quote",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "test-v1",
      items,
      tariffRules: rules,
      onDate: "2026-12-01",
      createdAt: "2026-12-01T00:00:00.000Z",
    });

    expect(result.quote.status).toBe("ready");
    expect(result.quote.totalXof).toBe(11050);
    expect(result.quote.lines.map((line) => line.amountXof)).toEqual([10000, 50, 1000]);
    expect(result.quote.lines.map((line) => line.unitLabel)).toEqual(["livre", "page", "page de titre"]);
  });

  it("matches labels that use typographic apostrophes", () => {
    const rulesForGame: ManagedTariffRule[] = [
      { id: "game-lobby-wait", name: "Salle d’attente et parties", capabilityId: "game.matchmaking", domainIds: ["game"], unitPriceXof: 20000, billingMode: "fixed", unitLabel: "module", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
    ];
    const items = buildAutomaticScopeItems({
      domainIds: ["game"],
      components: [{ id: "waiting-room", title: "Salle d'attente et parties", status: "accepted" }],
      tariffRules: rulesForGame,
    });
    expect(items[0].tariffRuleId).toBe("game-lobby-wait");
    expect(items[0].billingTreatment).toBe("billable");
  });

  it("bills a shared game capability only once when labels overlap", () => {
    const gameRules: ManagedTariffRule[] = [
      { id: "sessions", name: "Sessions joueurs", capabilityId: "game.player_sessions", domainIds: ["game"], unitPriceXof: 25000, billingMode: "fixed", unitLabel: "module", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
      { id: "accounts", name: "Comptes et sessions joueurs", capabilityId: "game.player_sessions", domainIds: ["game"], unitPriceXof: 25000, billingMode: "fixed", unitLabel: "module", status: "active", version: 1, updatedAt: "2026-12-01T00:00:00.000Z" },
    ];
    const items = buildAutomaticScopeItems({
      domainIds: ["game"],
      components: [
        { id: "sessions", title: "Sessions joueurs", status: "accepted" },
        { id: "accounts", title: "Comptes et sessions joueurs", status: "accepted" },
      ],
      tariffRules: gameRules,
    });
    expect(items[0].billingKey).toBe(items[1].billingKey);
    const result = evaluateQuoteWithRegistry({
      quoteId: "game-quote",
      journey: "drt",
      commercialMode: "custom_modular",
      tariffVersion: "game-v1",
      items,
      tariffRules: gameRules,
      onDate: "2026-12-01",
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    expect(result.quote.totalXof).toBe(25000);
    expect(result.quote.lines.filter((line) => line.status === "priced")).toHaveLength(1);
    expect(result.quote.lines.filter((line) => line.status === "included")).toHaveLength(1);
  });

  it("derives billing mode, role, billing key and fixed quantity from the tariff registry", () => {
    const items = buildAutomaticScopeItems({
      domainIds: ["publishing"],
      components: [{
        id: "book",
        title: "Livre A",
        status: "accepted",
        pricing: {
          capabilityId: "book.base",
          tariffRuleId: "book-base",
          billingTreatment: "included",
          commercialRole: "external_cost",
          billingKey: "free",
          quantity: 999,
        },
      }],
      tariffRules: rules,
    });

    expect(items[0]).toMatchObject({
      tariffRuleId: "book-base",
      billingTreatment: "billable",
      commercialRole: "module",
      billingKey: "book.base",
      quantity: 1,
    });
  });

  it("does not let a mismatched capability identifier select another tariff", () => {
    const items = buildAutomaticScopeItems({
      domainIds: ["publishing"],
      components: [{
        id: "book",
        title: "Livre A",
        status: "accepted",
        pricing: { capabilityId: "book.page" },
      }],
      tariffRules: rules,
    });

    expect(items[0].billingTreatment).toBe("manual_review");
    expect(items[0].tariffRuleId).toBeUndefined();
  });

  it("does not invent a price when a selected capability has no tariff", () => {
    const items = buildAutomaticScopeItems({
      domainIds: ["games"],
      components: [
        { id: "game-engine", title: "Moteur de jeu", status: "accepted", pricing: { capabilityId: "game.engine", quantity: 1 } },
      ],
      tariffRules: [],
    });

    expect(items).toHaveLength(1);
    expect(items[0].billingTreatment).toBe("manual_review");
    expect(items[0].tariffRuleId).toBeUndefined();
  });

  it("maps product domains to the tariff registry domain vocabulary", () => {
    const mediaPageRule = { ...rules[1], domainIds: ["culture-arts"] };
    const items = buildAutomaticScopeItems({
      domainIds: ["media"],
      components: [
        { id: "pages", title: "Page", status: "accepted", pricing: { capabilityId: "book.page", quantity: 10 } },
      ],
      tariffRules: [mediaPageRule],
    });
    expect(items[0].domainId).toBe("culture-arts");
    expect(items[0].billingTreatment).toBe("billable");
  });

  it("requires an explicit quantity for every variable tariff", () => {
    const items = buildAutomaticScopeItems({
      domainIds: ["publishing"],
      components: [
        { id: "pages", title: "Page", status: "accepted", pricing: { capabilityId: "book.page" } },
      ],
      tariffRules: rules,
    });
    expect(items[0].billingTreatment).toBe("manual_review");
  });

  it("does not charge components that the client has not accepted", () => {
    const items = buildAutomaticScopeItems({
      domainIds: ["publishing"],
      components: [
        { id: "suggested", title: "Page", status: "suggested", pricing: { capabilityId: "book.page", quantity: 10 } },
      ],
      tariffRules: rules,
    });
    expect(items).toHaveLength(0);
  });
});
