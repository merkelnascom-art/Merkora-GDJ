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
    vi.restoreAllMocks();
  });

  it("authenticates, reads, writes, reads back, and removes its temporary branch", async () => {
    vi.stubEnv("MERKORA_GITHUB_APP_ID", "5627977");
    vi.stubEnv("MERKORA_GITHUB_APP_INSTALLATION_ID", "178929095");
    vi.stubEnv("MERKORA_GITHUB_APP_PRIVATE_KEY", privateKey);
    vi.spyOn(Date, "now").mockReturnValue(1234567890);

    const probeId = (1234567890).toString(36);
    const branch = "merkora/connection-check-" + probeId;
    const marker = JSON.stringify({
      service: "MerKora GDJ",
      purpose: "temporary GitHub read-write verification",
      probeId,
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ token: "installation-token", permissions: { contents: "write", actions: "write" } }, 201))
      .mockResolvedValueOnce(jsonResponse({ full_name: "merkelnascom-art/Merkora-GDJ" }))
      .mockResolvedValueOnce(jsonResponse({ path: ".github/workflows/merkora-factory-worker.yml", state: "active" }))
      .mockResolvedValueOnce(jsonResponse({ object: { sha: "base-sha" } }))
      .mockResolvedValueOnce(jsonResponse({ ref: "refs/heads/" + branch }, 201))
      .mockResolvedValueOnce(jsonResponse({ content: { sha: "file-sha" } }, 201))
      .mockResolvedValueOnce(jsonResponse({
        content: Buffer.from(marker).toString("base64"),
        encoding: "base64",
      }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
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
    expect(fetchMock).toHaveBeenCalledTimes(8);
    expect(fetchMock.mock.calls[0][0]).toContain("/app/installations/178929095/access_tokens");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      permissions: { contents: "write", actions: "write" },
    });
    expect(String(fetchMock.mock.calls[3][0])).toContain("/actions/workflows/merkora-factory-worker.yml");
    expect(String(fetchMock.mock.calls[4][0])).toContain("/git/ref/heads/");
    expect(String(fetchMock.mock.calls[5][0])).toContain("/git/refs");
    expect(JSON.parse(String(fetchMock.mock.calls[5][1]?.body)).ref).toBe("refs/heads/" + branch);
    expect(fetchMock.mock.calls[6][1]?.method).toBe("PUT");
    expect(fetchMock.mock.calls[7][1]?.method).toBe("DELETE");
    expect(String(fetchMock.mock.calls[7][0])).toContain(encodeURIComponent(branch));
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
      permissions: { contents: "read", actions: "write" },
    }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(verifyMerkoraGitHubReadWrite()).resolves.toEqual({
      ok: false,
      reason: "write_access_denied",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
