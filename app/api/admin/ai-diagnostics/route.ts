import { NextResponse, type NextRequest } from "next/server";
import { isMerkoraAdminEmail } from "@/lib/supabase/admin-constants";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { classifyProviderResponse } from "@/lib/ai/provider-diagnostics";

export const dynamic = "force-dynamic";

type ProviderName = "openai" | "gemini" | "gateway";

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
        max_output_tokens: 8,
        store: false,
      }),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const result = classifyProviderResponse(response.status);
    return {
      provider: "openai" as const,
      ...result,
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
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.MERKORA_GEMINI_TEST_MODEL || "gemini-2.5-flash";
  if (!key) return { provider: "gemini" as const, status: "not_configured", model };

  const startedAt = Date.now();
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Réponds uniquement par le mot OK." }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        }),
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      },
    );
    const result = classifyProviderResponse(response.status);
    return {
      provider: "gemini" as const,
      ...result,
      model,
      latencyMs: Date.now() - startedAt,
      responseReceived: response.ok,
    };
  } catch (error) {
    return {
      provider: "gemini" as const,
      status: "network_error" as const,
      model,
      latencyMs: Date.now() - startedAt,
      errorType: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "connection",
    };
  }
}


async function checkGateway() {
  // On Vercel, OIDC is available automatically; a configured API key takes precedence.
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  const model = "Vercel AI Gateway · catalogue des modèles";
  if (!key) return { provider: "gateway" as const, status: "not_configured", model };

  const startedAt = Date.now();
  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/models", {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });
    const result = classifyProviderResponse(response.status);
    let availableModels: number | undefined;
    if (response.ok) {
      try {
        const payload = await response.json() as { data?: unknown[] };
        availableModels = Array.isArray(payload.data) ? payload.data.length : undefined;
      } catch { /* A successful auth response remains useful even if metadata is not JSON. */ }
    }
    return {
      provider: "gateway" as const,
      ...result,
      model,
      availableModels,
      latencyMs: Date.now() - startedAt,
      responseReceived: response.ok,
    };
  } catch (error) {
    return {
      provider: "gateway" as const,
      status: "network_error" as const,
      model,
      latencyMs: Date.now() - startedAt,
      errorType: error instanceof Error && error.name === "TimeoutError" ? "timeout" : "connection",
    };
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

  const [openai, gemini, gateway] = await Promise.all([checkOpenAI(), checkGemini(), checkGateway()]);
  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    environment: process.env.VERCEL_ENV || "unknown",
    results: [openai, gemini, gateway],
    note: "Aucun secret n'est renvoyé. OpenAI et Gemini effectuent une génération minimale ; AI Gateway vérifie l’authentification par son endpoint de modèles sans consommer de génération.",
  }, { headers: { "Cache-Control": "no-store" } });
}
