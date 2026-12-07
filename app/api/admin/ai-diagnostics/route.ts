import { NextResponse, type NextRequest } from "next/server";
import { isMerkoraAdminEmail } from "@/lib/supabase/admin-constants";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { classifyProviderResponse } from "@/lib/ai/provider-diagnostics";

export const dynamic = "force-dynamic";

type ProviderName = "openai" | "gemini" | "vercel_ai_gateway";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

async function checkOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  const model = process.env.MERKORA_OPENAI_TEST_MODEL || "gpt-4.1-mini";
  if (!key) return { provider: "openai" as const, status: "not_configured", model };

  const startedAt = Date.now();
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: "Réponds uniquement par le mot OK.",
        max_output_tokens: 32,
        store: false,
      }),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    const providerError = payload?.error;
    const result = classifyProviderResponse(response.status);
    return {
      provider: "openai" as const,
      ...result,
      providerCode: typeof providerError?.code === "string" ? providerError.code.slice(0, 120) : null,
      providerErrorType: typeof providerError?.type === "string" ? providerError.type.slice(0, 120) : null,
      providerMessage: typeof providerError?.message === "string" ? providerError.message.slice(0, 300) : null,
      model,
      latencyMs: Date.now() - startedAt,
      responseReceived: response.ok,
    };
  } catch (error) {
    return {
      provider: "openai" as const,
      status: "network_error" as const,
      model,
      latencyMs: Date.now() - startedAt,
      errorType: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "connection",
    };
  }
}

async function checkGemini() {
  const directKey = process.env.GEMINI_API_KEY;
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_AI_GATEWAY_API_KEY;
  const model = process.env.MERKORA_GEMINI_TEST_MODEL || "gemini-2.5-flash";
  if (!directKey && !gatewayKey) return { provider: "gemini" as const, status: "not_configured", model };

  const startedAt = Date.now();
  const viaGateway = !directKey && Boolean(gatewayKey);
  try {
    const response = viaGateway
      ? await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${gatewayKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: model.includes("/") ? model : `google/${model}`,
            messages: [{ role: "user", content: "Réponds uniquement par le mot OK." }],
            max_tokens: 8,
            temperature: 0,
          }),
          signal: AbortSignal.timeout(15000),
          cache: "no-store",
        })
      : await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent((model.startsWith("google/") ? model.slice(7) : model))}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": directKey!,
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: "Réponds uniquement par le mot OK." }] }],
              generationConfig: { maxOutputTokens: 8, temperature: 0 },
            }),
            signal: AbortSignal.timeout(15000),
            cache: "no-store",
          },
        );
    const payload = await response.json().catch(() => null);
    const providerError = payload?.error;
    const result = classifyProviderResponse(response.status);
    return {
      provider: "gemini" as const,
      ...result,
      providerCode: typeof providerError?.status === "string" ? providerError.status.slice(0, 120) : null,
      providerErrorType: typeof providerError?.code === "number" ? String(providerError.code) : null,
      providerMessage: typeof providerError?.message === "string" ? providerError.message.slice(0, 300) : null,
      model,
      connection: viaGateway ? "vercel_ai_gateway" as const : "direct_api" as const,
      latencyMs: Date.now() - startedAt,
      responseReceived: response.ok,
    };
  } catch (error) {
    return {
      provider: "gemini" as const,
      status: "network_error" as const,
      model,
      connection: viaGateway ? "vercel_ai_gateway" as const : "direct_api" as const,
      latencyMs: Date.now() - startedAt,
      errorType: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "connection",
    };
  }
}

async function checkVercelAIGateway() {
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_AI_GATEWAY_API_KEY;
  const model = "Vercel AI Gateway · catalogue des modèles";
  if (!key) return { provider: "vercel_ai_gateway" as const, status: "not_configured", model };
  const startedAt = Date.now();
  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/models", {
      method: "GET",
      headers: { Authorization: "Bearer " + key },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    const models = Array.isArray(payload?.data) ? payload.data : [];
    const result = classifyProviderResponse(response.status);
    return { provider: "vercel_ai_gateway" as const, ...result, model, modelsAvailable: models.length, latencyMs: Date.now() - startedAt, responseReceived: response.ok, providerMessage: response.ok ? null : "La passerelle a refusé l’authentification ou la requête." };
  } catch (error) {
    return { provider: "vercel_ai_gateway" as const, status: "network_error" as const, model, latencyMs: Date.now() - startedAt, errorType: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "connection" };
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Service d'administration indisponible." }, { status: 503 });
  }
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }
  if (!isMerkoraAdminEmail(user.email)) {
    return NextResponse.json({ error: "Accès administrateur refusé." }, { status: 403 });
  }

  const [openai, gemini, gateway] = await Promise.all([checkOpenAI(), checkGemini(), checkVercelAIGateway()]);
  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    environment: process.env.VERCEL_ENV || "unknown",
    results: [openai, gemini, gateway],
    note: "Aucun secret n'est renvoyé. Chaque contrôle effectue une requête minimale de génération sans stockage côté OpenAI.",
  }, { headers: { "Cache-Control": "no-store" } });
}
