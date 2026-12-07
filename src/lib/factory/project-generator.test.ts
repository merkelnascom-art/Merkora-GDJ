import { describe, expect, it } from "vitest";
import { generateProjectSource } from "./project-generator";
import { validateGeneratedProjectSource } from "./validate-generated-source";

describe("generateProjectSource", () => {
  it("requires at least one real project test before a build can pass", () => {
    const generated = generateProjectSource({
      projectName: "Projet de démonstration",
      projectDescription: "Projet issu d'un dossier validé.",
      modules: [],
    });
    const packageFile = generated.files.find((file) => file.path === "package.json");
    expect(packageFile).toBeDefined();
    const packageJson = JSON.parse(packageFile!.content);
    expect(packageJson.scripts.test).toBe("vitest run");
    expect(packageJson.scripts.test).not.toContain("passWithNoTests");
    expect(generated.files.some((file) => file.path === "src/components/module-workspace.tsx")).toBe(false);
    expect(generated.files.some((file) => file.path.startsWith("src/app/modules/"))).toBe(false);
    expect(generated.moduleIds).toEqual([]);
  });
});


  it("rejects the generic starter scaffold as a deliverable application", () => {
    const generated = generateProjectSource({
      projectName: "Projet client",
      projectDescription: "Une application issue du dossier validé.",
      modules: [],
    });
    expect(validateGeneratedProjectSource(generated)).toEqual({
      ok: false,
      reason: "unimplemented_scaffold",
    });
  });
