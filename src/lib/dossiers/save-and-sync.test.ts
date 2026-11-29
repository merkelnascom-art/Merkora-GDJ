import { describe, expect, it, vi } from "vitest";
import { persistDossierAndSync } from "./save-and-sync";
import type { StorageLike } from "./local-dossiers";

function memoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("Catalogue dossier persistence and synchronization", () => {
  it("saves locally before attempting cloud synchronization", async () => {
    const storage = memoryStorage();
    const fetcher = vi.fn(async () => {
      const saved = JSON.parse(storage.getItem("merkora:dossiers:v1") ?? "[]");
      expect(saved[0].journey).toBe("catalogue");
      return response({ dossier: { id: "catalogue-1", version: 1 } }, 201);
    });

    const result = await persistDossierAndSync(storage, {
      id: "catalogue-1", title: "Catalogue test", journey: "catalogue",
      payload: { selection: ["site"] }, version: 1, updatedAt: "2026-11-29T10:00:00.000Z",
    }, fetcher);

    expect(result.sync.status).toBe("synced");
    expect(result.dossier.journey).toBe("catalogue");
  });

  it("increments the local version when an existing dossier is edited and uses optimistic cloud concurrency", async () => {
    const storage = memoryStorage();
    await persistDossierAndSync(storage, {
      id: "catalogue-2", title: "Catalogue test", journey: "catalogue",
      payload: { selection: ["site"] }, version: 1, updatedAt: "2026-11-29T10:00:00.000Z",
    }, vi.fn(async () => response({ dossier: { id: "catalogue-2", version: 1 } }, 201)));

    const fetcher = vi.fn(async () => response({ dossier: { id: "catalogue-2", version: 2 } }));
    const result = await persistDossierAndSync(storage, {
      id: "catalogue-2", title: "Catalogue test", journey: "catalogue",
      payload: { selection: ["site", "mobile"] }, version: 1, updatedAt: "2026-11-29T10:05:00.000Z",
    }, fetcher);

    expect(result.dossier.version).toBe(2);
    expect(result.sync.status).toBe("synced");
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({
      journey: "catalogue", expectedVersion: 1, version: 2,
    });
  });

  it("keeps the local dossier when the cloud is unavailable", async () => {
    const storage = memoryStorage();
    const result = await persistDossierAndSync(storage, {
      id: "catalogue-3", title: "Catalogue test", journey: "catalogue",
      payload: { selection: ["site"] }, version: 1, updatedAt: "2026-11-29T10:00:00.000Z",
    }, vi.fn(async () => response({ error: "unavailable" }, 503)));

    expect(result.sync.status).toBe("unavailable");
    expect(JSON.parse(storage.getItem("merkora:dossiers:v1") ?? "[]")[0].id).toBe("catalogue-3");
  });

  it("keeps IDP as an independent journey when saving and synchronizing its intake draft", async () => {
    const storage = memoryStorage();
    const fetcher = vi.fn(async () => response({ dossier: { id: "idp-intake-1", version: 1 } }, 201));
    const result = await persistDossierAndSync(storage, {
      id: "idp-intake-1",
      title: "Accompagnement projet",
      journey: "idp",
      payload: { activity: "Formation", difficulty: "Suivi manuel", stage: "draft" },
      version: 1,
      updatedAt: "2026-11-29T12:00:00.000Z",
    }, fetcher);

    expect(result.dossier.journey).toBe("idp");
    expect(result.sync.status).toBe("synced");
    const [, init] = fetcher.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toMatchObject({ journey: "idp", id: "idp-intake-1" });
    expect(JSON.parse(storage.getItem("merkora:dossiers:v1") ?? "[]")[0].journey).toBe("idp");
  });

});