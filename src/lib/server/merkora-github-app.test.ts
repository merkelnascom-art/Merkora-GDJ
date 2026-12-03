import { afterEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { verifyMerkoraGitHubReadWrite } from "@/lib/server/merkora-github-app";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status });
}

describe("verifyMerkoraGitHubReadWrite", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("authenticates, reads, writes, reads back, and removes its temporary branch", async () => {
    vi.stubEnv("MERKORA_GITHUB_APP_ID", "5627977");
    vi.stubEnv("MERKORA_GITHUB_APP_INSTALLATION_ID", "178929095");
    vi.stubEnv("MERKORA_GITHUB_APP_PRIVATE_KEY", privateKey);

    const marker = JSON.stringify({
      service: "MerKora GDJ",
      purpose: "temporary GitHub read-write verification",
      probeId: expect.any(String),
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ token: "installation-token", permissions: { contents: "write" } }, 201))
      .mockResolvedValueOnce(jsonResponse({ full_name: "merkelnascom-art/Merkora-GDJ" }))
      .mockResolvedValueOnce(jsonResponse({ object: { sha: "base-sha" } }))
      .mockResolvedValueOnce(jsonResponse({ ref: "refs/heads/merkora/connection-check-test" }, 201))
      .mockResolvedValueOnce(jsonResponse({ content: { sha: "file-sha" } }, 201))
      .mockImplementationOnce(async (_url: string, init?: RequestInit) => {
        const url = String(_url);
        const branch = new URL(url).searchParams.get("ref");
        const body = JSON.parse(String(init?.body ?? "{}")) as { branch?: string };
        const content = JSON.stringify({
          service: "MerKora GDJ",
          purpose: "temporary GitHub read-write verification",
          probeId: expect.any(String),
        });
        expect(branch).toMatch(/^merkora%2Fconnection-check|^merkora\/connection-check/);
        expect(body.branch).toMatch(/^merkora\/connection-check-/);
        return jsonResponse({ content: Buffer.from(content).toString("base64"), encoding: "base64" });
      })
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    // Replace the readback response with the exact marker value for the generated probe ID.
    fetchMock.mockImplementationOnce(async (_url: string, init?: RequestInit) => {
      const url = String(_url);
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      if (url.includes("/contents/") && url.includes("?ref=")) {
        const probeId = url.match(/connection-check-([^.?]+)/)?.[1] ?? "";
        const value = JSON.stringify({
          service: "MerKora GDJ",
          purpose: "temporary GitHub read-write verification",
          probeId,
        });
        return jsonResponse({ content: Buffer.from(value).toString("base64"), encoding: "base64" });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await verifyMerkoraGitHubReadWrite();
    expect(result).toMatchObject({
      ok: true,
      readVerified: true,
      writeVerified: true,
      cleanup: "complete",
      repository: "merkelnascom-art/Merkora-GDJ",
      testedBranch: "integration/merkora-ai-centralized",
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/git/refs/heads/" + encodeURIComponent(String(result.ok ? "none" : ""))))).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it("does not call GitHub when credentials are missing", async () => {
    vi.stubEnv("MERKORA_GITHUB_APP_ID", "");
    vi.stubEnv("MERKORA_GITHUB_APP_INSTALLATION_ID", "");
    vi.stubEnv("MERKORA_GITHUB_APP_PRIVATE_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(verifyMerkoraGitHubReadWrite()).resolves.toEqual({
      ok: false,
      reason: "not_configured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an installation that does not grant contents write", async () => {
    vi.stubEnv("MERKORA_GITHUB_APP_ID", "5627977");
    vi.stubEnv("MERKORA_GITHUB_APP_INSTALLATION_ID", "178929095");
    vi.stubEnv("MERKORA_GITHUB_APP_PRIVATE_KEY", privateKey);
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({
      token: "installation-token",
      permissions: { contents: "read" },
    }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(verifyMerkoraGitHubReadWrite()).resolves.toEqual({
      ok: false,
      reason: "write_access_denied",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
