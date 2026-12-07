import { describe, expect, it } from "vitest";
import { safeArtifactPath } from "./task-agent";

describe("factory task agent boundaries", () => {
  it("allows project source and documentation paths only", () => {
    expect(safeArtifactPath("src/app/page.tsx")).toBe(true);
    expect(safeArtifactPath("docs/architecture.md")).toBe(true);
    expect(safeArtifactPath("package.json")).toBe(false);
    expect(safeArtifactPath("src/../.env")).toBe(false);
    expect(safeArtifactPath("src/app/../../package.json")).toBe(false);
    expect(safeArtifactPath("src/next.config.js")).toBe(false);
    expect(safeArtifactPath("src/.env.local")).toBe(false);
    expect(safeArtifactPath("docs/.env.production")).toBe(false);
  });
});
