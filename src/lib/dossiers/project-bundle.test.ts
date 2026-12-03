import { describe, expect, it, vi } from "vitest";
import { beginUnderstanding } from "@/lib/merkora-core/situation-intake-engine";
import type { ProjectUnderstanding } from "@/lib/merkora-core/project-diagnostic";
import { isDrtUnderstandingSessionPayload } from "@/lib/merkora-core/journey-boundaries";
import type { StorageLike } from "./local-dossiers";
import { persistMerkoraProjectBundle } from "./project-bundle";

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const fetcher = vi.fn(async (_input: string, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body)) as { id: string; version: number };
  return jsonResponse({ dossier: { id: body.id, version: body.version } }, init?.method === "POST" ? 201 : 200);
});

describe("shared MerKora project bundle", () => {
  it("keeps the legacy DRT session shape while adding structured project artifacts", async () => {
    const storage = new MemoryStorage();
    const session = beginUnderstanding("Je veux une plateforme web pour organiser mon activité.");
    const understanding = { id: "understanding-test" } as ProjectUnderstanding;

    const result = await persistMerkoraProjectBundle(storage, session, { understanding }, fetcher);

    expect(result.sync.status).toBe("synced");
    expect(isDrtUnderstandingSessionPayload(result.dossier.payload)).toBe(true);
    expect(result.dossier.payload.id).toBe(session.id);
    expect(result.dossier.payload.merkoraProjectBundle).toMatchObject({
      schemaVersion: 1,
      artifacts: { understanding },
    });
  });

  it("merges later engine artifacts without losing the diagnostic dossier", async () => {
    const storage = new MemoryStorage();
    const session = beginUnderstanding("Je veux une plateforme web pour organiser mon activité.");
    const understanding = { id: "understanding-test" } as ProjectUnderstanding;

    const first = await persistMerkoraProjectBundle(storage, session, { understanding }, fetcher);
    const next = await persistMerkoraProjectBundle(storage, session, {
      productDefinition: { id: "definition-test" } as never,
      solutionProposal: { id: "proposal-test" } as never,
    }, fetcher);

    expect(next.dossier.payload.merkoraProjectBundle?.artifacts).toMatchObject({
      understanding,
      productDefinition: { id: "definition-test" },
      solutionProposal: { id: "proposal-test" },
    });
    expect(next.dossier.version).toBe(first.dossier.version + 1);
    expect(next.sync).toMatchObject({ status: "synced", syncedVersion: next.dossier.version });
  });

  it("keeps a local project bundle when cloud synchronization is unauthenticated", async () => {
    const storage = new MemoryStorage();
    const session = beginUnderstanding("Je veux une plateforme web.");
    const unauthenticated = vi.fn().mockResolvedValue(jsonResponse({ error: "Authentication required." }, 401));

    const result = await persistMerkoraProjectBundle(storage, session, {
      understanding: { id: "understanding-local" } as ProjectUnderstanding,
    }, unauthenticated);

    expect(result.sync.status).toBe("unauthenticated");
    expect(result.dossier.payload.merkoraProjectBundle?.artifacts.understanding).toMatchObject({ id: "understanding-local" });
    expect(unauthenticated).toHaveBeenCalledOnce();
  });
});
