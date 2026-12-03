import "server-only";
import { sign } from "node:crypto";

const API = "https://api.github.com";
const OWNER = "merkelnascom-art";
const REPOSITORY = "Merkora-GDJ";
const TARGET_BRANCH = "integration/merkora-ai-centralized";

type VerifyResult =
  | { ok: true; readVerified: true; writeVerified: true; cleanup: "complete"; repository: string; testedBranch: string }
  | { ok: false; reason: "not_configured" | "invalid_configuration" | "app_auth_rejected" | "repository_access_denied" | "read_access_denied" | "write_access_denied" | "readback_failed" | "cleanup_pending" | "network_error"; httpStatus?: number; cleanupBranch?: string };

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
 * Performs an explicit, reversible GitHub App permission check.
 * It reads the target branch, creates a short-lived probe branch, writes and
 * reads one marker file, then deletes the probe branch. It never touches the
 * protected branch or dispatches the factory workflow.
 */
export async function verifyMerkoraGitHubReadWrite(): Promise<VerifyResult> {
  const appId = process.env.MERKORA_GITHUB_APP_ID;
  const installationId = process.env.MERKORA_GITHUB_APP_INSTALLATION_ID;
  const privateKey = process.env.MERKORA_GITHUB_APP_PRIVATE_KEY;

  if (!appId || !installationId || !privateKey) return { ok: false, reason: "not_configured" };
  if (!/^\\d+$/.test(appId) || !/^\\d+$/.test(installationId) || privateKey.length < 100) {
    return { ok: false, reason: "invalid_configuration" };
  }

  let probeBranch: string | undefined;
  let writeVerified = false;

  try {
    const jwt = appJwt(appId, privateKey);
    const tokenResponse = await githubRequest(
      API + "/app/installations/" + installationId + "/access_tokens",
      jwt,
      "POST",
      { permissions: { contents: "write" } },
    );
    if (!tokenResponse.ok) return { ok: false, reason: "app_auth_rejected", httpStatus: tokenResponse.status };

    const tokenPayload = await tokenResponse.json().catch(() => null);
    const token = tokenPayload && typeof tokenPayload.token === "string" ? tokenPayload.token : "";
    if (!token || tokenPayload?.permissions?.contents !== "write") {
      return { ok: false, reason: "write_access_denied" };
    }

    const repositoryResponse = await githubRequest(API + "/repos/" + OWNER + "/" + REPOSITORY, token);
    if (!repositoryResponse.ok) return { ok: false, reason: "repository_access_denied", httpStatus: repositoryResponse.status };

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
    if (!writeResponse.ok) return { ok: false, reason: "write_access_denied", httpStatus: writeResponse.status };
    writeVerified = true;

    const readUrl = contentUrl + "?ref=" + encodeURIComponent(probeBranch);
    const readResponse = await githubRequest(readUrl, token);
    if (!readResponse.ok) return { ok: false, reason: "readback_failed", httpStatus: readResponse.status };
    const readPayload = await readResponse.json().catch(() => null);
    const decoded = typeof readPayload?.content === "string"
      ? Buffer.from(readPayload.content.replace(/\\n/g, ""), "base64").toString("utf8")
      : "";
    if (decoded !== marker) return { ok: false, reason: "readback_failed" };

    const cleanup = await githubRequest(
      API + "/repos/" + OWNER + "/" + REPOSITORY + "/git/refs/heads/" + encodeURIComponent(probeBranch),
      token,
      "DELETE",
    );
    if (cleanup.status !== 204) return { ok: false, reason: "cleanup_pending", httpStatus: cleanup.status, cleanupBranch: probeBranch };

    return {
      ok: true,
      readVerified: true,
      writeVerified: true,
      cleanup: "complete",
      repository: OWNER + "/" + REPOSITORY,
      testedBranch: TARGET_BRANCH,
    };
  } catch {
    if (probeBranch && writeVerified) {
      return { ok: false, reason: "cleanup_pending", cleanupBranch: probeBranch };
    }
    return { ok: false, reason: "network_error" };
  }
}
