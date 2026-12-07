import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { generateFactoryTaskPlan } from "../../../../../supabase/functions/_shared/factory-task-planner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalize(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

async function sha256(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalize(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function POST(request: NextRequest) {
  const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const aiGatewayKey = process.env.AI_GATEWAY_API_KEY;
  if (!serviceKey || !supabaseUrl || !aiGatewayKey) {
    return NextResponse.json({ error: "factory_task_planner_server_configuration_missing" }, { status: 503 });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!bearer || !safeEqual(bearer, serviceKey)) {
    return NextResponse.json({ error: "factory_task_planner_server_auth_required" }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 150_000) {
    return NextResponse.json({ error: "factory_task_planner_input_too_large" }, { status: 413 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!isRecord(body) || !isUuid(body.projectId) || !isUuid(body.outboxId) ||
      !isUuid(body.claimToken) || !Number.isInteger(body.planVersion) ||
      Number(body.planVersion) < 1 || typeof body.planDigest !== "string" ||
      !/^[a-f0-9]{64}$/i.test(body.planDigest) || typeof body.scopeDigest !== "string" ||
      !/^[a-f0-9]{64}$/i.test(body.scopeDigest) || !isRecord(body.approvedPlan) ||
      (body.model !== undefined && (typeof body.model !== "string" ||
        !/^[a-zA-Z0-9._/-]{1,120}$/.test(body.model)))) {
    return NextResponse.json({ error: "factory_task_planner_payload_invalid" }, { status: 400 });
  }

  const includedScope = body.approvedPlan.includedScope;
  if (!Array.isArray(includedScope) || includedScope.length < 1 || includedScope.length > 30) {
    return NextResponse.json({ error: "factory_task_planner_scope_invalid" }, { status: 409 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: outbox, error: outboxError } = await admin
    .from("gdj_factory_handoff_outbox")
    .select("id,claim_token,lease_expires_at,invoice_id,client_user_id")
    .eq("id", body.outboxId)
    .eq("claim_token", body.claimToken)
    .gt("lease_expires_at", new Date().toISOString())
    .maybeSingle();
  if (outboxError || !outbox) {
    return NextResponse.json({ error: "factory_task_planner_claim_invalid" }, { status: 409 });
  }
  const { data: invoice, error: invoiceError } = await admin
    .from("client_invoices").select("id,quote_version_id,client_user_id,payment_status")
    .eq("id", outbox.invoice_id).eq("client_user_id", outbox.client_user_id).maybeSingle();
  if (invoiceError || !invoice || invoice.payment_status !== "paid") {
    return NextResponse.json({ error: "factory_task_planner_invoice_not_paid" }, { status: 409 });
  }
  const { data: quoteVersion, error: quoteVersionError } = await admin
    .from("client_quote_versions").select("quote_id,client_user_id")
    .eq("id", invoice.quote_version_id).eq("client_user_id", invoice.client_user_id).maybeSingle();
  if (quoteVersionError || !quoteVersion) {
    return NextResponse.json({ error: "factory_task_planner_quote_version_missing" }, { status: 409 });
  }
  const { data: quote, error: quoteError } = await admin
    .from("client_quotes").select("request_id,client_user_id")
    .eq("id", quoteVersion.quote_id).eq("client_user_id", invoice.client_user_id).maybeSingle();
  if (quoteError || !quote) {
    return NextResponse.json({ error: "factory_task_planner_quote_missing" }, { status: 409 });
  }
  const { data: clientRequest, error: requestError } = await admin
    .from("client_requests").select("project_id,user_id")
    .eq("id", quote.request_id).eq("user_id", invoice.client_user_id).maybeSingle();
  if (requestError || !clientRequest || clientRequest.project_id !== body.projectId) {
    return NextResponse.json({ error: "factory_task_planner_project_mismatch" }, { status: 409 });
  }

  const { data: versions, error: versionError } = await admin
    .from("project_memory_plan_versions")
    .select("payload,payload_digest,scope_digest")
    .eq("project_id", body.projectId).eq("version", body.planVersion).limit(1);
  const version = versions?.[0];
  if (versionError || !version || version.payload_digest !== body.planDigest ||
      version.scope_digest !== body.scopeDigest ||
      canonicalize(version.payload) !== canonicalize(body.approvedPlan) ||
      await sha256(version.payload) !== body.planDigest ||
      await sha256(includedScope) !== body.scopeDigest) {
    return NextResponse.json({ error: "factory_task_planner_approved_plan_mismatch" }, { status: 409 });
  }

  try {
    const generated = await generateFactoryTaskPlan(body.approvedPlan, {
      apiKey: aiGatewayKey,
      model: typeof body.model === "string" ? body.model : "google/gemini-2.5-flash-lite",
    });
    return NextResponse.json(generated, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "factory_task_planner_failed";
    const status = message.includes("rate_limited") ? 429 :
      message.includes("gateway") ? 502 : 400;
    return NextResponse.json({ error: message.slice(0, 300) }, { status });
  }
}
