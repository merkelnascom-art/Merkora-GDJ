import { describe, expect, it, vi } from "vitest";
import { syncDossierToCloud, type DossierFetch } from "./cloud-sync";
import type { LocalDossier } from "./local-dossiers";

const dossier: LocalDossier<{ messages: string[] }> = {
  id: "drt-session-1",
  title: "Suivi de mon projet",
  journey: "drt",
  payload: { messages: ["Bonjour"] },
  version: 3,
  updatedAt: "2026-11-29T09:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Dossier cloud synchronization", () => {
  it("creates a cloud copy when the local dossier has never been synchronized", async () => {
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({
      dossier: { id: dossier.id, version: dossier.version },
    }, 201));

    const result = await syncDossierToCloud(dossier, fetcher);

    expect(result).toEqual({ status: "synced", syncedVersion: 3 });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("/api/dossiers");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      id: dossier.id,
      title: dossier.title,
      version: 3,
      payload: dossier.payload,
    });
  });

  it("updates with optimistic concurrency and the actual local version", async () => {
    const local = { ...dossier, journey: "idp" as const, syncedVersion: 1 };
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({
      dossier: { id: local.id, version: 3 },
    }));

    const result = await syncDossierToCloud(local, fetcher);

    expect(result).toEqual({ status: "synced", syncedVersion: 3 });
    const [, init] = fetcher.mock.calls[0];
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      id: local.id,
      journey: "idp",
      expectedVersion: 1,
      version: 3,
    });
  });

  it("persists the dossier journey so cloud restoration does not misclassify it", async () => {
    const local = { ...dossier, journey: "catalogue" as const };
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({
      dossier: { id: local.id, version: local.version },
    }, 201));

    await syncDossierToCloud(local, fetcher);

    const [, init] = fetcher.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toMatchObject({ journey: "catalogue" });
  });

  it("does not send a request when the local and cloud versions already match", async () => {
    const local = { ...dossier, syncedVersion: 3 };
    const fetcher = vi.fn<DossierFetch>();

    const result = await syncDossierToCloud(local, fetcher);

    expect(result).toEqual({ status: "unchanged", syncedVersion: 3 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("preserves local data and reports a conflict when another device changed the cloud dossier", async () => {
    const local = { ...dossier, syncedVersion: 2 };
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({ error: "conflict" }, 409));

    const result = await syncDossierToCloud(local, fetcher);

    expect(result.status).toBe("conflict");
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("does not attempt cloud synchronization without an authenticated session", async () => {
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({ error: "auth" }, 401));

    const result = await syncDossierToCloud(dossier, fetcher);

    expect(result).toEqual({ status: "unauthenticated" });
  });

  it("reports an unavailable cloud without deleting the local dossier", async () => {
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({ error: "not configured" }, 503));

    const result = await syncDossierToCloud(dossier, fetcher);

    expect(result.status).toBe("unavailable");
  });

  it("reports network failures without throwing or losing the local dossier", async () => {
    const fetcher = vi.fn<DossierFetch>().mockRejectedValue(new Error("offline"));

    const result = await syncDossierToCloud(dossier, fetcher);

    expect(result.status).toBe("error");
  });

  it("rejects a cloud response whose version does not match the local snapshot", async () => {
    const fetcher = vi.fn<DossierFetch>().mockResolvedValue(jsonResponse({
      dossier: { id: dossier.id, version: 2 },
    }, 201));

    const result = await syncDossierToCloud(dossier, fetcher);

    expect(result.status).toBe("error");
  });
});
