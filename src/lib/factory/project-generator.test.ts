import { describe, expect, it } from "vitest";
import { generateProjectSource } from "./project-generator";
import { validateGeneratedProjectSource } from "./validate-generated-source";
import { createProjectMemoryDigest } from "./project-memory-digest";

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


  it("accepts a project-specific app after starter placeholders are replaced", () => {
    const generated = generateProjectSource({
      projectName: "Gestion des commandes",
      projectDescription: "Suivi des commandes et des clients.",
      modules: [],
    });
    const files = generated.files.map((file) => {
      if (file.path === "src/app/page.tsx") {
        return { ...file, content: 'export default function Home() { return <main><h1>Gestion des commandes</h1></main>; }' };
      }
      if (file.path === "README.md") {
        return { ...file, content: "# Gestion des commandes\n\nApplication de suivi des commandes et des clients.\n" };
      }
      return file;
    });
    const digest = createProjectMemoryDigest({ generatorVersion: generated.generatorVersion, files });
    const validation = validateGeneratedProjectSource({ ...generated, files, digest });
    expect(validation.ok).toBe(true);
  });
