import { describe, expect, it } from "vitest";
import { generateProjectSource } from "./project-generator";

describe("generateProjectSource", () => {
  it("requires at least one real project test before a build can pass", () => {
    const generated = generateProjectSource({
      projectName: "Projet de démonstration",
      projectDescription: "Projet issu d'un dossier validé.",
      modules: [{ id: "orders", title: "Commandes", description: "Gestion des commandes." }],
    });
    const packageFile = generated.files.find((file) => file.path === "package.json");
    expect(packageFile).toBeDefined();
    const packageJson = JSON.parse(packageFile!.content);
    expect(packageJson.scripts.test).toBe("vitest run");
    expect(packageJson.scripts.test).not.toContain("passWithNoTests");
  });
});
