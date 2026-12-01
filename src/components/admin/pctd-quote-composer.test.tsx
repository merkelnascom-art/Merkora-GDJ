import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PctdQuoteComposer } from "./pctd-quote-composer";

describe("PCTD quote composer — validated MerKora design handoff", () => {
  it("shows the validated design dossier and requires real tariff lines before quote calculation", () => {
    const html = renderToStaticMarkup(<PctdQuoteComposer
      requests={[{
        id: "request-1",
        user_email: "client@example.com",
        project_id: "project-bubble-yes",
        project_title: "Bubble Yes",
        admin_status: "to_review",
        created_at: "2026-12-01T11:00:00.000Z",
        payload: {
          designApproval: {
            status: "validated",
            approvedAt: "2026-12-01T11:00:00.000Z",
            visual: { palette: "violet", device: "mobile" },
          },
          projectDossier: {
            proposal: {
              productProfile: { productTypeId: "game" },
              components: [
                { id: "rooms", title: "Salons de jeu", status: "accepted" },
                { id: "rules", title: "Règles personnalisées", status: "modified" },
              ],
              unresolvedPoints: ["Règles de modération à préciser"],
            },
            workspaces: {
              roles: [{ id: "owner", label: "Administrateur propriétaire", enabled: true }],
            },
          },
          pctdScopeItems: [],
        },
      }]}
      tariffs={[]}
    />);
    expect(html).toContain("Maquette validée");
    expect(html).toContain("Salons de jeu");
    expect(html).toContain("Règles personnalisées");
    expect(html).toContain("Règles de modération à préciser");
    expect(html).toContain("Retenu");
    expect(html).toContain("Modifié");
    expect(html).toContain("aucune ligne commerciale n'a été tarifée");
    expect(html).not.toContain("Aucune demande client en attente de devis.");
  });
});
