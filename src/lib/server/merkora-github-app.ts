import "server-only";
import { sign } from "node:crypto";

const API = "https://api.github.com";
const OWNER = "merkelnascom-art";
const REPOSITORY = "Merkora-GDJ";
const TARGET_BRANCH = "integration/merkora-ai-centralized";

type VerifyResult =
  | { ok: true; readVerified: true; writeVerified: true; cleanup: "complete"; repository: string; testedBranch: string }
  | { ok: false; reason: "not_configured" | "invalid_configuration" | "app_auth_rejected" | "repository_access_denied" | "read_access_denied" | "write_access_denied" | "workflow_access_denied" | "readback_failed" | "cleanup_pending" | "network_error"; httpStatus?: number; cleanupBranch?: string };

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function appJwt(appId: string, privateKeyValue: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId }));
  const unsigned = header + "." + payload;
  const privateKey = privateKeyValue.replace(/\\n/g, "\n");
  const signature = sign("RSA-SHA256", Buffer.from(unsigned), privateKey).toString("base64url");
  return unsigned + "." + signature;
}

async function githubRequest(url: string, token: string, method = "GET", body?: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
}

/**
 * Reversible permission probe. Reads the central branch, creates a temporary
 * branch, writes and reads a marker file, then deletes the temporary branch.
 * It never changes the protected branch or dispatches a factory workflow.
 */
export async function verifyMerkoraGitHubReadWrite(): Promise<VerifyResult> {
  const appId = process.env.MERKORA_GITHUB_APP_ID;
  const installationId = process.env.MERKORA_GITHUB_APP_INSTALLATION_ID;
  const privateKey = process.env.MERKORA_GITHUB_APP_PRIVATE_KEY;

  if (!appId || !installationId || !privateKey) return { ok: false, reason: "not_configured" };
  if (!/^\d+$/.test(appId) || !/^\d+$/.test(installationId) || privateKey.length < 100) {
    return { ok: false, reason: "invalid_configuration" };
  }

  let probeBranch: string | undefined;
  let token = "";
  const cleanupBranch = async () => {
    if (!probeBranch || !token) return true;
    try {
      const response = await githubRequest(
        API + "/repos/" + OWNER + "/" + REPOSITORY + "/git/refs/heads/" + encodeURIComponent(probeBranch),
        token,
        "DELETE",
      );
      if (response.status === 204 || response.status === 404) {
        probeBranch = undefined;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  try {
    const jwt = appJwt(appId, privateKey);
    const tokenResponse = await githubRequest(
      API + "/app/installations/" + installationId + "/access_tokens",
      jwt,
      "POST",
      { permissions: { contents: "write", actions: "write" } },
    );
    if (!tokenResponse.ok) return { ok: false, reason: "app_auth_rejected", httpStatus: tokenResponse.status };

    const tokenPayload = await tokenResponse.json().catch(() => null);
    token = tokenPayload && typeof tokenPayload.token === "string" ? tokenPayload.token : "";
    if (!token || tokenPayload?.permissions?.contents !== "write" || tokenPayload?.permissions?.actions !== "write") {
      return { ok: false, reason: "write_access_denied" };
    }

    const repositoryResponse = await githubRequest(API + "/repos/" + OWNER + "/" + REPOSITORY, token);
    if (!repositoryResponse.ok) return { ok: false, reason: "repository_access_denied", httpStatus: repositoryResponse.status };

    const workflowResponse = await githubRequest(
      API + "/repos/" + OWNER + "/" + REPOSITORY + "/actions/workflows/merkora-factory-worker.yml",
      token,
    );
    if (!workflowResponse.ok) return { ok: false, reason: "workflow_access_denied", httpStatus: workflowResponse.status };
    const workflowPayload = await workflowResponse.json().catch(() => null);
    if (workflowPayload?.state !== "active" || workflowPayload?.path !== ".github/workflows/merkora-factory-worker.yml") {
      return { ok: false, reason: "workflow_access_denied" };
    }

    const refUrl = API + "/repos/" + OWNER + "/" + REPOSITORY +
      "/git/ref/heads/" + encodeURIComponent(TARGET_BRANCH);
    const refResponse = await githubRequest(refUrl, token);
    if (!refResponse.ok) return { ok: false, reason: "read_access_denied", httpStatus: refResponse.status };
    const refPayload = await refResponse.json().catch(() => null);
    const baseSha = refPayload?.object?.sha;
    if (typeof baseSha !== "string" || !baseSha) return { ok: false, reason: "read_access_denied" };

    const probeId = Date.now().toString(36);
    probeBranch = "merkora/connection-check-" + probeId;
    const createBranch = await githubRequest(
      API + "/repos/" + OWNER + "/" + REPOSITORY + "/git/refs",
      token,
      "POST",
      { ref: "refs/heads/" + probeBranch, sha: baseSha },
    );
    if (!createBranch.ok) return { ok: false, reason: "write_access_denied", httpStatus: createBranch.status };

    const path = ".merkora-connection-check-" + probeId + ".json";
    const marker = JSON.stringify({ service: "MerKora GDJ", purpose: "temporary GitHub read-write verification", probeId });
    const contentUrl = API + "/repos/" + OWNER + "/" + REPOSITORY + "/contents/" + encodeURIComponent(path);
    const writeResponse = await githubRequest(contentUrl, token, "PUT", {
      message: "test(integrations): temporary GitHub App write verification",
      content: Buffer.from(marker, "utf8").toString("base64"),
      branch: probeBranch,
    });
    if (!writeResponse.ok) {
      const cleaned = await cleanupBranch();
      return cleaned
        ? { ok: false, reason: "write_access_denied", httpStatus: writeResponse.status }
        : { ok: false, reason: "cleanup_pending", cleanupBranch: probeBranch };
    }

    const readResponse = await githubRequest(contentUrl + "?ref=" + encodeURIComponent(probeBranch), token);
    if (!readResponse.ok) {
      const cleaned = await cleanupBranch();
      return cleaned
        ? { ok: false, reason: "readback_failed", httpStatus: readResponse.status }
        : { ok: false, reason: "cleanup_pending", cleanupBranch: probeBranch };
    }
    const readPayload = await readResponse.json().catch(() => null);
    const decoded = typeof readPayload?.content === "string"
      ? Buffer.from(readPayload.content.replace(/\\n/g, ""), "base64").toString("utf8")
      : "";
    if (decoded !== marker) {
      const cleaned = await cleanupBranch();
      return cleaned
        ? { ok: false, reason: "readback_failed" }
        : { ok: false, reason: "cleanup_pending", cleanupBranch: probeBranch };
    }

    const cleaned = await cleanupBranch();
    if (!cleaned) return { ok: false, reason: "cleanup_pending", cleanupBranch: probeBranch };

    return {
      ok: true,
      readVerified: true,
      writeVerified: true,
      cleanup: "complete",
      repository: OWNER + "/" + REPOSITORY,
      testedBranch: TARGET_BRANCH,
    };
  } catch {
    const cleaned = await cleanupBranch();
    if (!cleaned) return { ok: false, reason: "cleanup_pending", cleanupBranch: probeBranch };
    return { ok: false, reason: "network_error" };
  }
}
