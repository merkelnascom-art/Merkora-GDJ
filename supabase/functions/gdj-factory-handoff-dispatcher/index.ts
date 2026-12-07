import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { importPKCS8, SignJWT } from "npm:jose@5.9.6";
import { buildFactoryJobPayload, type VerifiedFactoryHandoff } from "../_shared/factory-handoff-job.ts";
import { validateFactoryTaskPlan, type FactoryTaskPlan } from "../_shared/factory-task-plan.ts";
import { buildFactoryScope } from "../_shared/factory-plan-scope.ts";

const GITHUB_API = "https://api.github.com";
const GITHUB_OWNER = "merkelnascom-art";
const GITHUB_REPOSITORY = "Merkora-GDJ";
const GITHUB_WORKFLOW = "merkora-factory-worker.yml";
const GITHUB_WORKFLOW_REF = "integration/merkora-ai-centralized";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
function canonicalize(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("non_finite_number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`;
  }
  throw new TypeError("unsupported_json_value");
}
async function digest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalize(value));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function secretKey(): string | null {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as JsonRecord;
    return typeof keys.default === "string" ? keys.default : null;
  } catch {
    return null;
  }
}
function publishableKey(): string | null {
  const direct = Deno.env.get("SUPABASE_ANON_KEY");
  if (direct) return direct;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}") as JsonRecord;
    return typeof keys.default === "string" ? keys.default : null;
  } catch {
    return null;
  }
}
function derLength(length: number): Uint8Array {
  if (length < 128) return Uint8Array.of(length);
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>>= 8;
  }
  return Uint8Array.from([0x80 | bytes.length, ...bytes]);
}
function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
function toPkcs8Pem(pem: string): string {
  if (pem.includes("BEGIN PRIVATE KEY")) return pem;
  const match = /-----BEGIN RSA PRIVATE KEY-----([\s\S]+?)-----END RSA PRIVATE KEY-----/.exec(pem);
  if (!match) throw new Error("github_app_private_key_format_invalid");
  const base64 = match[1].replace(/\s/g, "");
  const binary = atob(base64);
  const pkcs1 = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const algorithm = Uint8Array.from([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86,
    0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ]);
  const octetString = concatBytes(Uint8Array.of(0x04), derLength(pkcs1.length), pkcs1);
  const body = concatBytes(Uint8Array.of(0x02, 0x01, 0x00), algorithm, octetString);
  const pkcs8 = concatBytes(Uint8Array.of(0x30), derLength(body.length), body);
  let binaryPem = "";
  for (const byte of pkcs8) binaryPem += String.fromCharCode(byte);
  const encoded = btoa(binaryPem).match(/.{1,64}/g)?.join("\n") ?? "";
  return `-----BEGIN PRIVATE KEY-----\n${encoded}\n-----END PRIVATE KEY-----`;
}
async function githubInstallationToken(): Promise<string> {
  const appId = Deno.env.get("MERKORA_GITHUB_APP_ID")?.trim();
  const installationId = Deno.env.get("MERKORA_GITHUB_APP_INSTALLATION_ID")?.trim();
  const privateKey = Deno.env.get("MERKORA_GITHUB_APP_PRIVATE_KEY");
  if (!appId || !installationId || !privateKey) throw new Error("github_app_not_configured");
  if (!/^\d+$/.test(appId) || !/^\d+$/.test(installationId)) {
    throw new Error("github_app_configuration_invalid");
  }

  const now = Math.floor(Date.now() / 1000);
  const signingKey = await importPKCS8(toPkcs8Pem(privateKey), "RS256");
  const jwt = await new SignJWT({ iat: now - 60, exp: now + 540 })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(appId)
    .sign(signingKey);

  const response = await fetch(
    `${GITHUB_API}/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${jwt}`,
        "x-github-api-version": "2022-11-28",
        "content-type": "application/json",
      },
      body: JSON.stringify({ permissions: { actions: "write" } }),
      signal: AbortSignal.timeout(12_000),
    },
  );
  if (!response.ok) throw new Error("github_installation_token_rejected");
  const data: unknown = await response.json();
  if (!isRecord(data) || typeof data.token !== "string" ||
      !isRecord(data.permissions) || data.permissions.actions !== "write") {
    throw new Error("github_installation_token_invalid");
  }
  return data.token;
}
async function dispatchWorkflow(projectId: string, jobId: string): Promise<"dispatched" | "rejected" | "unknown"> {
  let token: string;
  try {
    token = await githubInstallationToken();
  } catch (error) {
    if (error instanceof Error && error.message === "github_app_not_configured") throw error;
    if (error instanceof Error && error.message === "github_app_configuration_invalid") throw error;
    throw new Error("github_authentication_failed");
  }

  let response: Response;
  try {
    response = await fetch(
      `${GITHUB_API}/repos/${GITHUB_OWNER}/${GITHUB_REPOSITORY}/actions/workflows/${GITHUB_WORKFLOW}/dispatches`,
      {
        method: "POST",
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          ref: GITHUB_WORKFLOW_REF,
          inputs: { project_id: projectId, job_id: jobId },
        }),
        signal: AbortSignal.timeout(12_000),
      },
    );
  } catch {
    // GitHub may have accepted the dispatch before the connection failed.
    // Never retry this state automatically: reconcile Actions first.
    return "unknown";
  }
  if (response.status === 204) return "dispatched";
  return response.status >= 500 ? "unknown" : "rejected";
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  const tokenMatch = /^Bearer\s+(.+)$/.exec(authorization);
  if (!tokenMatch) return json({ error: "authentication_required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = publishableKey();
  const serviceKey = secretKey();
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "dispatcher_backend_not_configured" }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const isInternalServiceCall = tokenMatch[1] === serviceKey;

  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
  if (!isRecord(body)) return json({ error: "invalid_payload" }, 400);
  const paymentId = body.paymentId;
  let outboxId = body.outboxId;
  const invoiceId = body.invoiceId;
  const staffActionRequested = body.staffActionRequested === true;
  if ((paymentId !== undefined && !isUuid(paymentId)) ||
      (outboxId !== undefined && !isUuid(outboxId)) ||
      (invoiceId !== undefined && !isUuid(invoiceId)) ||
      [paymentId, outboxId, invoiceId].filter((value) => value !== undefined).length !== 1) {
    return json({ error: "payment_outbox_or_invoice_id_required" }, 400);
  }
  if (isInternalServiceCall && (typeof invoiceId !== "string" ||
      paymentId !== undefined || outboxId !== undefined || staffActionRequested)) {
    return json({ error: "internal_dispatch_invoice_only" }, 400);
  }

  let userId: string | null = null;
  let isAdmin = false;
  if (!isInternalServiceCall) {
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
    if (authError || !authData.user) return json({ error: "invalid_user_session" }, 401);
    userId = authData.user.id;
    const { data: isAdminData, error: adminCheckError } = await userClient.rpc("is_merkora_admin");
    isAdmin = !adminCheckError && isAdminData === true;
  }
  if (staffActionRequested && !isAdmin) return json({ error: "authorized_staff_required" }, 403);

  if (typeof invoiceId === "string") {
    if (!isInternalServiceCall && !isAdmin) {
      const { data: invoiceOwner, error: ownerError } = await admin
        .from("client_invoices").select("client_user_id").eq("id", invoiceId).maybeSingle();
      if (ownerError || !invoiceOwner || invoiceOwner.client_user_id !== userId) {
        return json({ error: "handoff_owner_mismatch" }, 403);
      }
    }
    const { data: ensured, error: ensureError } = await admin.rpc(
      "gdj_ensure_factory_handoff_for_paid_invoice",
      { p_invoice_id: invoiceId },
    );
    if (ensureError || !isRecord(ensured) || !isUuid(ensured.outbox_id)) {
      return json({ error: "paid_invoice_handoff_creation_failed" }, 409);
    }
    outboxId = ensured.outbox_id;
  }

  // Fail closed: no automatic or staff-triggered factory work is dispatched
  // until an administrator explicitly enables the audited global AI switch.
  const { data: runtimeControl, error: runtimeControlError } = await admin
    .from("merkora_runtime_settings")
    .select("factory_ai_enabled")
    .eq("setting_key", "global")
    .maybeSingle();
  if (runtimeControlError || runtimeControl?.factory_ai_enabled !== true) {
    return json({
      error: "factory_ai_disabled",
      message: "La Fabrique IA est désactivée ou son contrôle runtime n'est pas installé.",
    }, 423);
  }
  const previewBypassSecret = Deno.env.get("VERCEL_AUTOMATION_BYPASS_SECRET")?.trim() ?? "";
  if (!previewBypassSecret) {
    return json({
      error: "factory_agent_preview_bypass_missing",
      message: "L'accès automatisé au Preview protégé n'est pas configuré ; aucun worker n'est déclenché.",
    }, 423);
  }

  let outboxQuery = admin.from("gdj_factory_handoff_outbox").select("*").limit(1);
  if (typeof paymentId === "string") outboxQuery = outboxQuery.eq("invoice_payment_id", paymentId);
  if (typeof outboxId === "string") outboxQuery = outboxQuery.eq("id", outboxId);
  const { data: outbox, error: outboxError } = await outboxQuery.maybeSingle();
  if (outboxError || !outbox) return json({ error: "factory_handoff_not_found" }, 404);
  if (!isInternalServiceCall && outbox.client_user_id !== userId && !isAdmin) {
    return json({ error: "handoff_owner_mismatch" }, 403);
  }

  const { data: verifiedHandoff, error: verifiedHandoffError } = await admin.rpc(
    "gdj_ensure_factory_handoff_for_paid_invoice",
    { p_invoice_id: outbox.invoice_id },
  );
  if (verifiedHandoffError || !isRecord(verifiedHandoff) ||
      verifiedHandoff.outbox_id !== outbox.id ||
      (outbox.invoice_payment_id === null && verifiedHandoff.external_payment !== true) ||
      (outbox.invoice_payment_id !== null && verifiedHandoff.payment_id !== outbox.invoice_payment_id)) {
    return json({ error: "verified_invoice_receipt_or_outbox_mismatch" }, 409);
  }

  const claimToken = crypto.randomUUID();
  const { data: claim, error: claimError } = await admin.rpc("gdj_claim_factory_handoff", {
    p_outbox_id: outbox.id,
    p_claim_token: claimToken,
  });
  if (claimError) return json({ error: "handoff_claim_unavailable", detail: claimError.code }, 503);
  if (!isRecord(claim) || claim.claimed !== true) {
    return json({ status: outbox.status, claimed: false, message: "Le dossier est déjà pris en charge ou n'est pas relançable." }, 202);
  }

  const finish = async (
    status: string,
    jobId: string | null,
    errorCode: string | null = null,
    safeError: string | null = null,
  ) => {
    const { data, error } = await admin.rpc("gdj_finish_factory_handoff", {
      p_outbox_id: outbox.id,
      p_claim_token: claimToken,
      p_status: status,
      p_factory_job_id: jobId,
      p_dispatch_run_id: null,
      p_error_code: errorCode,
      p_error: safeError,
    });
    if (error || !isRecord(data) || data.updated !== true) {
      throw new Error("handoff_claim_lost_during_finalize");
    }
    return data;
  };

  try {
    const { data: invoice, error: invoiceError } = await admin
      .from("client_invoices")
      .select("id,quote_version_id,client_user_id,total_amount,payment_status")
      .eq("id", outbox.invoice_id)
      .eq("client_user_id", outbox.client_user_id)
      .maybeSingle();
    if (invoiceError || !invoice || invoice.payment_status !== "paid" ||
        Number(invoice.total_amount) <= 0) {
      await finish("blocked", null, "invoice_payment_mismatch", "La facture ne correspond pas à un reçu acquitté.");
      return json({ status: "blocked", reason: "invoice_payment_mismatch" }, 409);
    }

    let paymentAmountXof = Number(invoice.total_amount);
    if (outbox.invoice_payment_id !== null) {
      const { data: walletPayment, error: paymentError } = await admin
        .from("gdj_invoice_payments")
        .select("id,invoice_id,client_user_id,amount_xof,status")
        .eq("id", outbox.invoice_payment_id)
        .eq("invoice_id", invoice.id)
        .eq("client_user_id", invoice.client_user_id)
        .maybeSingle();
      if (paymentError || !walletPayment || walletPayment.status !== "paid" ||
          Number(walletPayment.amount_xof) !== Number(invoice.total_amount)) {
        await finish("blocked", null, "payment_not_confirmed", "Le paiement GDJ n'est pas confirmé.");
        return json({ status: "blocked", reason: "payment_not_confirmed" }, 409);
      }
      paymentAmountXof = Number(walletPayment.amount_xof);
    } else if (verifiedHandoff.external_payment !== true) {
      await finish("blocked", null, "external_invoice_receipt_missing", "Le reçu externe vérifié est introuvable.");
      return json({ status: "blocked", reason: "external_invoice_receipt_missing" }, 409);
    }

    const payment = {
      invoice_id: invoice.id,
      client_user_id: invoice.client_user_id,
      amount_xof: paymentAmountXof,
      status: "paid",
    };

    const { data: launches, error: launchError } = await admin
      .from("client_project_launches")
      .select("request_id,client_user_id,required_amount,confirmed_amount_at_launch")
      .eq("client_user_id", payment.client_user_id)
      .eq("invoice_id", invoice.id);
    const launch = launches?.find((row) =>
      Number(row.required_amount) > 0 &&
      Number(row.confirmed_amount_at_launch) >= Number(row.required_amount),
    );
    if (launchError || !launch) {
      await finish("awaiting_prerequisites", null, "commercial_launch_not_confirmed", "Le lancement commercial n'est pas confirmé.");
      return json({ status: "awaiting_prerequisites", reason: "commercial_launch_not_confirmed" }, 202);
    }

    const { data: version, error: versionError } = await admin
      .from("client_quote_versions")
      .select("id,quote_id,client_user_id")
      .eq("id", invoice.quote_version_id)
      .eq("client_user_id", payment.client_user_id)
      .maybeSingle();
    if (versionError || !version) {
      await finish("blocked", null, "quote_version_missing", "La version de devis d'origine est introuvable.");
      return json({ status: "blocked", reason: "quote_version_missing" }, 409);
    }

    const { data: quote, error: quoteError } = await admin
      .from("client_quotes")
      .select("id,request_id,client_user_id")
      .eq("id", version.quote_id)
      .eq("client_user_id", payment.client_user_id)
      .maybeSingle();
    if (quoteError || !quote || quote.request_id !== launch.request_id) {
      await finish("blocked", null, "quote_request_mismatch", "Le devis et la demande commerciale ne correspondent pas.");
      return json({ status: "blocked", reason: "quote_request_mismatch" }, 409);
    }

    const { data: clientRequest, error: requestError } = await admin
      .from("client_requests")
      .select("id,user_id,project_id,project_title,factory_launch_mode")
      .eq("id", quote.request_id)
      .eq("user_id", payment.client_user_id)
      .maybeSingle();
    if (requestError || !clientRequest || typeof clientRequest.project_id !== "string") {
      await finish("awaiting_prerequisites", null, "project_link_missing", "La demande n'est pas reliée à un projet.");
      return json({ status: "awaiting_prerequisites", reason: "project_link_missing" }, 202);
    }

    let { data: project, error: projectError } = await admin
      .from("user_projects")
      .select("id,user_id")
      .eq("id", clientRequest.project_id)
      .maybeSingle();

    // DRT dossiers use a conversation ID as their commercial project key,
    // while the durable user_projects row may not have been materialized yet.
    // Recover it only from the exact dossier conversation and exact owner;
    // never attach a dossier belonging to another account.
    if (!project && !projectError) {
      const { data: dossier, error: dossierError } = await admin
        .from("user_project_dossiers")
        .select("id,user_id,title,version,journey,payload,updated_at")
        .eq("user_id", payment.client_user_id)
        .eq("payload->>conversationId", clientRequest.project_id)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!dossierError && dossier && isRecord(dossier.payload)) {
        const originalDescription = typeof dossier.payload.originalDescription === "string"
          ? dossier.payload.originalDescription
          : typeof dossier.payload.summary === "string" ? dossier.payload.summary : "";
        const domains = Array.isArray((dossier.payload.reasoning as JsonRecord | undefined)?.domains)
          ? (dossier.payload.reasoning as JsonRecord).domains as unknown[]
          : [];
        const category = typeof domains[0] === "string" ? domains[0] : "general";
        const { data: createdProject, error: createProjectError } = await admin
          .from("user_projects")
          .insert({
            id: clientRequest.project_id,
            user_id: payment.client_user_id,
            title: typeof clientRequest.project_title === "string" && clientRequest.project_title.trim()
              ? clientRequest.project_title.trim().slice(0, 160)
              : dossier.title.slice(0, 160),
            category: category.slice(0, 100),
            problem: (originalDescription || dossier.title).slice(0, 10000),
            desired_outcome: (typeof dossier.payload.summary === "string"
              ? dossier.payload.summary
              : originalDescription || dossier.title).slice(0, 10000),
            budget: "À définir",
            urgency: "normal",
            status: "discovery",
            recommendations: [],
          })
          .select("id,user_id")
          .maybeSingle();

        if (!createProjectError && createdProject) {
          project = createdProject;
          projectError = null;
        } else if (createProjectError?.code === "23505") {
          // A concurrent, idempotent materialization may have won the race.
          const { data: racedProject, error: racedProjectError } = await admin
            .from("user_projects")
            .select("id,user_id")
            .eq("id", clientRequest.project_id)
            .maybeSingle();
          project = racedProject;
          projectError = racedProjectError;
        } else {
          projectError = createProjectError;
        }
      } else {
        projectError = dossierError;
      }
    }

    if (projectError || !project || project.user_id !== payment.client_user_id) {
      await finish("awaiting_prerequisites", null, "project_owner_mismatch", "Le projet durable est absent ou son propriétaire ne correspond pas au dossier client.");
      return json({ status: "awaiting_prerequisites", reason: "project_owner_mismatch" }, 202);
    }

    const launchMode = claim.launch_mode ?? clientRequest.factory_launch_mode;
    if (launchMode !== "automatic" && launchMode !== "staff_required") {
      await finish("awaiting_prerequisites", null, "launch_mode_unclassified", "Le mode de lancement doit être classifié par un administrateur.");
      return json({ status: "awaiting_prerequisites", reason: "launch_mode_unclassified" }, 202);
    }

    let { data: plans, error: plansError } = await admin
      .from("project_memory_plan_versions")
      .select("version,payload,payload_digest,scope_digest")
      .eq("project_id", project.id)
      .order("version", { ascending: false })
      .limit(30);

    // MerKora prepares the first draft directly from validated dossier evidence.
    // The budget-authorizing administrator is recorded as the responsible actor;
    // this creates NO client consent and NO approval of the plan.
    if (!plansError && (!plans || plans.length === 0)) {
      const { data: sourceDossier, error: sourceDossierError } = await admin
        .from("user_project_dossiers")
        .select("id,title,version,journey,payload,updated_at")
        .eq("user_id", payment.client_user_id)
        .eq("payload->>conversationId", clientRequest.project_id)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const source = isRecord(sourceDossier?.payload) ? sourceDossier.payload : null;
      const includedScope = buildFactoryScope(source?.evidence);

      if (includedScope.length > 0 && sourceDossier && source && isUuid(outbox.dispatch_budget_approved_by)) {
        const planPayload = {
          schemaVersion: 1,
          status: "draft_for_review",
          projectId: project.id,
          projectTitle: String(clientRequest.project_title ?? sourceDossier?.title ?? "Projet MerKora").slice(0, 160),
          sourceDossier: {
            id: sourceDossier.id,
            version: Number(sourceDossier.version ?? 1),
            journey: sourceDossier.journey ?? "drt",
          },
          summary: typeof source.summary === "string" ? source.summary : null,
          originalDescription: typeof source.originalDescription === "string"
            ? source.originalDescription : null,
          includedScope,
          unresolvedQuestions: Array.isArray(source.unresolvedQuestions) ? source.unresolvedQuestions : [],
          contradictions: Array.isArray(source.contradictions) ? source.contradictions : [],
          explicitUnknowns: Array.isArray(source.unknowns) ? source.unknowns : [],
          sourceDossierUpdatedAt: sourceDossier.updated_at ?? null,
          generationMethod: "merkora_orchestrator_validated_evidence_only",
        };
        if (new TextEncoder().encode(JSON.stringify(planPayload)).byteLength > 120000) {
          await finish(
            "awaiting_prerequisites",
            null,
            "factory_dossier_too_large_for_safe_compilation",
            "Le dossier dépasse la capacité de compilation intégrale. Aucune information n'a été tronquée.",
          );
          return json({
            status: "awaiting_prerequisites",
            reason: "factory_dossier_too_large_for_safe_compilation",
            fabricationStarted: false,
            message: "Le dossier est trop volumineux pour être compilé sans perte. Il doit être consolidé avant toute fabrication.",
          }, 202);
        }
        const payloadDigest = await digest(planPayload);
        const scopeDigest = await digest(includedScope);
        const { data: latestPlan } = await admin.from("project_memory_plan_versions")
          .select("version,payload_digest,scope_digest")
          .eq("project_id", project.id).order("version", { ascending: false }).limit(1).maybeSingle();
        const nextVersion = Number(latestPlan?.version ?? 0) + 1;
        if (!latestPlan || latestPlan.payload_digest !== payloadDigest || latestPlan.scope_digest !== scopeDigest) {
          await admin.from("project_memory_plan_versions").insert({
            project_id: project.id,
            version: nextVersion,
            payload: planPayload,
            payload_digest: payloadDigest,
            scope_digest: scopeDigest,
            created_by: outbox.dispatch_budget_approved_by,
          });
        }
      }

      const refreshed = await admin.from("project_memory_plan_versions")
        .select("version,payload,payload_digest,scope_digest")
        .eq("project_id", project.id).order("version", { ascending: false }).limit(30);
      plans = refreshed.data;
      plansError = refreshed.error;
    }

    if (plansError || !plans?.length) {
      await finish("awaiting_prerequisites", null, "approved_plan_missing", "Le plan de fabrication ne peut pas être généré à partir des preuves validées.");
      return json({ status: "awaiting_prerequisites", reason: "approved_plan_missing" }, 202);
    }

    let verified: VerifiedFactoryHandoff | null = null;
    let verifiedPlanPayload: JsonRecord | null = null;
    for (const plan of plans) {
      if (!isRecord(plan.payload) || !Array.isArray(plan.payload.includedScope) ||
          plan.payload.includedScope.length < 1 || plan.payload.includedScope.length > 30 ||
          typeof plan.payload_digest !== "string" || typeof plan.scope_digest !== "string" ||
          await digest(plan.payload) !== plan.payload_digest ||
          await digest(plan.payload.includedScope) !== plan.scope_digest) continue;

      const { data: approvalRows, error: approvalError } = await admin
        .from("project_memory_approvals")
        .select("id,approval_kind,decision,plan_digest,scope_digest,actor_user_id,ai_processing_consent")
        .eq("project_id", project.id)
        .eq("plan_version", plan.version)
        .eq("decision", "approved")
        .eq("plan_digest", plan.payload_digest)
        .eq("scope_digest", plan.scope_digest);
      if (approvalError) continue;

      const approvals = (approvalRows ?? []).flatMap((row) => {
        if (!isUuid(row.id) || !isUuid(row.actor_user_id)) return [];
        if (!["client_scope", "admin_review", "execution_authorization"].includes(String(row.approval_kind))) return [];
        return [{
          id: row.id,
          kind: row.approval_kind as VerifiedFactoryHandoff["approvals"][number]["kind"],
          actorUserId: row.actor_user_id,
          aiProcessingConsent: row.ai_processing_consent === true,
        }];
      });
      const requiredKinds = ["client_scope", "admin_review", "execution_authorization"] as const;
      const approvalCounts = new Map<string, number>();
      for (const approval of approvals) {
        approvalCounts.set(approval.kind, (approvalCounts.get(approval.kind) ?? 0) + 1);
      }
      if (requiredKinds.some((kind) => approvalCounts.get(kind) !== 1)) continue;
      if (!approvals.some((approval) => approval.kind === "client_scope" && approval.aiProcessingConsent)) continue;

      verified = {
        outboxId: outbox.id,
        invoiceId: invoice.id,
        clientUserId: payment.client_user_id,
        projectId: project.id,
        planVersion: Number(plan.version),
        planDigest: plan.payload_digest,
        scopeDigest: plan.scope_digest,
        approvals,
        launchMode,
      };
      verifiedPlanPayload = plan.payload;
      break;
    }

    if (!verified || !verifiedPlanPayload) {
      await finish("awaiting_prerequisites", null, "approvals_or_plan_missing", "Le plan exact et ses trois validations sont incomplets.");
      return json({ status: "awaiting_prerequisites", reason: "approvals_or_plan_missing" }, 202);
    }

    const budgetApproved = Boolean(
      claim.dispatch_budget_approved_at &&
      isUuid(claim.dispatch_budget_approved_by) &&
      Number.isSafeInteger(Number(claim.dispatch_budget_limit_xof)) &&
      Number(claim.dispatch_budget_limit_xof) > 0,
    );
    if (!budgetApproved) {
      await finish("awaiting_cost_authorization", null, "dispatch_budget_not_approved", "L'autorisation du budget externe doit être enregistrée avant toute génération IA de tâches ou exécution.");
      return json({ status: "awaiting_cost_authorization", reason: "dispatch_budget_not_approved", taskPlanningStarted: false }, 202);
    }

    if (launchMode === "staff_required" && staffActionRequested && !isAdmin) {
      await finish("blocked", null, "staff_not_authorized", "Le déclenchement exige un membre du personnel autorisé.");
      return json({ status: "blocked", reason: "staff_not_authorized" }, 403);
    }

    const { data: existingJob, error: existingJobError } = await admin
      .from("project_factory_jobs")
      .select("id,plan_digest,scope_digest,status,manifest")
      .eq("project_id", project.id)
      .eq("correlation_id", outbox.id)
      .maybeSingle();
    if (existingJobError) {
      await finish("failed_retryable", null, "factory_job_lookup_failed", "La vérification d'un travail de fabrication existant a échoué.");
      return json({ status: "failed_retryable", reason: "factory_job_lookup_failed" }, 503);
    }

    let taskPlan: FactoryTaskPlan;
    let taskPlanModel: string;
    let taskPlanCreatedAt: string;
    if (existingJob) {
      if (existingJob.plan_digest !== verified.planDigest ||
          existingJob.scope_digest !== verified.scopeDigest ||
          !isRecord(existingJob.manifest) ||
          !isRecord(existingJob.manifest.taskPlan) ||
          typeof existingJob.manifest.taskPlanDigest !== "string" ||
          typeof existingJob.manifest.taskPlannerModel !== "string" ||
          typeof existingJob.manifest.taskPlanCreatedAt !== "string") {
        await finish("blocked", existingJob.id, "existing_factory_job_plan_mismatch", "Un travail antérieur existe avec un plan de tâches absent ou différent. Réconciliation administrative requise.");
        return json({ status: "blocked", factoryJobId: existingJob.id, reason: "existing_factory_job_plan_mismatch" }, 409);
      }
      taskPlan = validateFactoryTaskPlan(existingJob.manifest.taskPlan, verifiedPlanPayload.includedScope);
      const storedTaskPlanDigest = await digest(taskPlan);
      if (storedTaskPlanDigest !== existingJob.manifest.taskPlanDigest) {
        await finish("blocked", existingJob.id, "existing_factory_task_plan_digest_mismatch", "L'empreinte du plan de tâches enregistré ne correspond plus à son contenu.");
        return json({ status: "blocked", factoryJobId: existingJob.id, reason: "existing_factory_task_plan_digest_mismatch" }, 409);
      }
      taskPlanModel = existingJob.manifest.taskPlannerModel;
      taskPlanCreatedAt = existingJob.manifest.taskPlanCreatedAt;
    } else {
      if (Deno.env.get("MERKORA_FACTORY_TASK_PLANNING_ENABLED") !== "true") {
        await finish("awaiting_prerequisites", null, "factory_task_planner_disabled", "Le planificateur IA n'est pas activé.");
        return json({ status: "awaiting_prerequisites", reason: "factory_task_planner_disabled", taskPlanningStarted: false }, 202);
      }
      const plannerModel = Deno.env.get("MERKORA_FACTORY_TASK_PLANNER_MODEL")?.trim() ||
        "google/gemini-2.5-flash-lite";
      const plannerResponse = await fetch(
        "https://merkoragdj-git-integration-merkora-ai-centralized-wall-trade.vercel.app/api/internal/factory/plan",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            "x-vercel-protection-bypass": previewBypassSecret,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            outboxId: outbox.id,
            claimToken,
            planVersion: verified.planVersion,
            planDigest: verified.planDigest,
            scopeDigest: verified.scopeDigest,
            approvedPlan: verifiedPlanPayload,
            model: plannerModel,
          }),
          signal: AbortSignal.timeout(60_000),
        },
      );
      const plannerPayload = await plannerResponse.json().catch(() => ({}));
      if (!plannerResponse.ok || !isRecord(plannerPayload) ||
          !isRecord(plannerPayload.plan) || typeof plannerPayload.model !== "string") {
        const reason = isRecord(plannerPayload) && typeof plannerPayload.error === "string"
          ? plannerPayload.error : "factory_task_planner_proxy_failed";
        if (reason.startsWith("factory_task_plan_blocked_by_unresolved_material_decision")) {
          await finish(
            "awaiting_prerequisites",
            null,
            "factory_task_plan_blocked_by_unresolved_material_decision",
            "Une décision importante du dossier doit être clarifiée avant la fabrication.",
          );
          return json({
            status: "awaiting_prerequisites",
            reason: "factory_task_plan_blocked_by_unresolved_material_decision",
            fabricationStarted: false,
            message: "Une décision importante reste ambiguë. Aucun worker ni code de fabrication n'a été lancé.",
          }, 202);
        }
        await finish("failed_retryable", null, "factory_task_planner_proxy_failed", reason.slice(0, 500));
        return json({ status: "failed_retryable", reason }, 503);
      }
      taskPlan = validateFactoryTaskPlan(plannerPayload.plan, verifiedPlanPayload.includedScope);
      taskPlanModel = plannerPayload.model;
      taskPlanCreatedAt = new Date().toISOString();
    }

    const taskPlanDigest = await digest(taskPlan);
    const payload = buildFactoryJobPayload(verified, taskPlan, {
      digest: taskPlanDigest,
      model: taskPlanModel,
      createdAt: taskPlanCreatedAt,
    });

    let jobId = existingJob?.id ?? null;
    if (!jobId) {
      const { data: created, error: createError } = await admin.rpc("create_factory_job_with_tasks", {
        p_job: payload.job,
        p_tasks: payload.tasks,
      });
      jobId = isRecord(created) && typeof created.job_id === "string" ? created.job_id : null;
      if (!jobId && createError) {
        const { data: racedJob } = await admin.from("project_factory_jobs")
          .select("id,plan_digest,scope_digest,manifest")
          .eq("project_id", project.id)
          .eq("correlation_id", outbox.id)
          .maybeSingle();
        if (racedJob && racedJob.plan_digest === verified.planDigest &&
            racedJob.scope_digest === verified.scopeDigest &&
            isRecord(racedJob.manifest) &&
            racedJob.manifest.taskPlanDigest === taskPlanDigest) {
          jobId = racedJob.id;
        }
      }
    }

    if (!jobId) {
      await finish("failed_retryable", null, "factory_job_creation_failed", "La création atomique du travail et de ses tâches IA a échoué.");
      return json({ status: "failed_retryable", reason: "factory_job_creation_failed" }, 503);
    }

    if (launchMode === "staff_required" && !staffActionRequested) {
      await finish("awaiting_staff", jobId);
      return json({
        status: "awaiting_staff",
        factoryJobId: jobId,
        taskPlanReady: true,
        taskCount: taskPlan.tasks.length,
        taskPlanDigest,
        executionStarted: false,
      }, 202);
    }

    const dispatch = await dispatchWorkflow(project.id, jobId);
    if (dispatch === "dispatched") {
      await finish("dispatched", jobId);
      return json({
        status: "dispatched",
        factoryJobId: jobId,
        taskPlanReady: true,
        taskCount: taskPlan.tasks.length,
        taskPlanDigest,
        taskPlannerModel: taskPlanModel,
        executionStarted: false,
        workerDispatched: true,
        message: "GitHub Actions a accepté le lancement. Le worker doit encore réclamer le dossier et revérifier les autorisations avant toute Sandbox.",
      }, 202);
    }
    if (dispatch === "unknown") {
      await finish("dispatch_unknown", jobId, "github_dispatch_outcome_unknown", "Résultat GitHub incertain. Vérifier Actions avant toute nouvelle tentative.");
      return json({
        status: "dispatch_unknown",
        factoryJobId: jobId,
        taskPlanReady: true,
        executionStarted: false,
        message: "Le résultat du déclenchement est incertain. Une vérification GitHub manuelle est requise avant toute reprise.",
      }, 202);
    }
    await finish("failed_retryable", jobId, "github_dispatch_rejected", "GitHub a refusé le déclenchement ; le dossier reste en attente.");
    return json({
      status: "failed_retryable",
      factoryJobId: jobId,
      taskPlanReady: true,
      executionStarted: false,
      reason: "github_dispatch_rejected",
    }, 502);
  } catch (error) {
    const code = error instanceof Error ? error.message : "dispatcher_unexpected_error";
    if (code.startsWith("factory_dossier_")) {
      try {
        await finish(
          "awaiting_prerequisites",
          null,
          code.split(":")[0],
          "Le dossier doit être consolidé avant toute fabrication. Aucune information n'a été tronquée.",
        );
      } catch {
        return json({ error: "handoff_finalize_failed" }, 503);
      }
      return json({
        status: "awaiting_prerequisites",
        reason: code.split(":")[0],
        fabricationStarted: false,
        message: "Le dossier dépasse une limite de compilation intégrale. Il doit être consolidé avant toute fabrication.",
      }, 202);
    }
    if (code.startsWith("factory_task_plan_blocked_by_unresolved_material_decision")) {
      try {
        await finish(
          "awaiting_prerequisites",
          null,
          "factory_task_plan_blocked_by_unresolved_material_decision",
          "Une décision importante du dossier doit être clarifiée avant la fabrication.",
        );
      } catch {
        return json({ error: "handoff_finalize_failed" }, 503);
      }
      return json({
        status: "awaiting_prerequisites",
        reason: "factory_task_plan_blocked_by_unresolved_material_decision",
        fabricationStarted: false,
        message: "Une décision importante reste ambiguë. Aucun worker ni code de fabrication n'a été lancé.",
      }, 202);
    }
    const safeCode = code.startsWith("github_") || code.startsWith("factory_task_planner_") ||
      code.startsWith("factory_task_plan_") ? code : "dispatcher_processing_failed";
    try {
      await finish("failed_retryable", null, safeCode, "Le traitement du dossier de lancement a échoué. Une reprise contrôlée est nécessaire.");
    } catch {
      return json({ error: "handoff_finalize_failed" }, 503);
    }
    return json({ status: "failed_retryable", error: safeCode }, 503);
  }
});
