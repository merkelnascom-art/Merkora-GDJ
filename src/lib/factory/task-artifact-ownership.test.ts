import { describe, expect, it } from "vitest";
import { findFactoryArtifactConflict } from "./task-artifact-ownership";

describe("factory artifact ownership", () => {
  const tasks = new Map([
    ["build_checkout", { key: "build_checkout", dependsOn: [] }],
    ["build_catalogue", { key: "build_catalogue", dependsOn: [] }],
    ["integrate_workspace", { key: "integrate_workspace", dependsOn: ["build_checkout"] }],
  ]);

  it("rejects overlapping writes from independent parallel tasks", () => {
    const conflict = findFactoryArtifactConflict(
      tasks.get("build_catalogue")!,
      ["src/app/page.tsx"],
      tasks,
      new Map([["src/app/page.tsx", "build_checkout"]]),
    );
    expect(conflict).toEqual({ path: "src/app/page.tsx", ownerTaskKey: "build_checkout" });
  });

  it("allows a downstream task to refine an ancestor-owned file", () => {
    const conflict = findFactoryArtifactConflict(
      tasks.get("integrate_workspace")!,
      ["src/app/page.tsx"],
      tasks,
      new Map([["src/app/page.tsx", "build_checkout"]]),
    );
    expect(conflict).toBeNull();
  });

  it("allows a task to update its own file on a retry", () => {
    const conflict = findFactoryArtifactConflict(
      tasks.get("build_checkout")!,
      ["src/app/page.tsx"],
      tasks,
      new Map([["src/app/page.tsx", "build_checkout"]]),
    );
    expect(conflict).toBeNull();
  });
});
