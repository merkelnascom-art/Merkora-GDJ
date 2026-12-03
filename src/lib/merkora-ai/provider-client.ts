import {
  routeWithProviderFallback,
  type MerkoraAIProvider,
  type ProviderAttempt,
  type ProviderRouteResult,
} from "./provider-router";

export interface MerkoraProviderMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface MerkoraProviderEnvironment {
  openaiApiKey?: string;
  geminiApiKey?: string;
  aiGatewayApiKey?: string;
  openaiModel?: string;
  geminiModel?: string;
}

export interface GenerateAssistantResponseInput {
  messages: readonly MerkoraProviderMessage[];
  env: MerkoraProviderEnvironment;
  fetcher?: typeof fetch;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function responseStatus(httpStatus: number): ProviderAttempt["status"] {
  if (httpStatus === 401) return "invalid_key";
  if (httpStatus === 403) return "permission_denied";
  if (httpStatus === 429) return "quota_or_rate_limit";
  return "provider_error";
}

function extractOpenAIText(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) return undefined;
  const first = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) return undefined;
  return typeof first.message.content === "string" ? first.message.content.trim() : undefined;
}

function extractGeminiText(payload: unknown): string | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) return undefined;
  const first = payload.candidates[0];
  if (!isRecord(first) || !isRecord(first.content) || !Array.isArray(first.content.parts)) return undefined;
  const text = first.content.parts
    .filter(isRecord)
    .map((part) => typeof part.text === "string" ? part.text : "")
    .join("")
    .trim();
  return text || undefined;
}

function toGeminiContents(messages: readonly MerkoraProviderMessage[]) {
  return messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    }));
}

async function invokeProvider(
  provider: MerkoraAIProvider,
  input: GenerateAssistantResponseInput,
  fetcher: typeof fetch,
): Promise<ProviderAttempt> {
  const useGatewayForGemini = provider === "gemini" && !input.env.geminiApiKey && Boolean(input.env.aiGatewayApiKey);
  const apiKey = provider === "openai" ? input.env.openaiApiKey : input.env.geminiApiKey || input.env.aiGatewayApiKey;
  if (!apiKey) {
    return { provider, status: "not_configured", httpStatus: null, errorCode: "provider_key_missing" };
  }

  const model = provider === "openai"
    ? input.env.openaiModel || "gpt-4.1-mini"
    : input.env.geminiModel || "gemini-2.5-flash";

  try {
    const response = provider === "openai" || useGatewayForGemini
      ? await fetcher(
          provider === "openai"
            ? "https://api.openai.com/v1/chat/completions"
            : "https://ai-gateway.vercel.sh/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: provider === "openai" ? model : (model.includes("/") ? model : `google/${model}`),
              messages: input.messages,
              temperature: 0.25,
              max_tokens: 700,
            }),
            signal: AbortSignal.timeout(25000),
            cache: "no-store",
          },
        )
      : await fetcher(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              ...(input.messages.find((message) => message.role === "system")
                ? { systemInstruction: { parts: [{ text: input.messages.find((message) => message.role === "system")!.content }] } }
                : {}),
              contents: toGeminiContents(input.messages),
              generationConfig: { maxOutputTokens: 700, temperature: 0.25 },
            }),
            signal: AbortSignal.timeout(25000),
            cache: "no-store",
          },
        );

    if (!response.ok) {
      return {
        provider,
        status: responseStatus(response.status),
        httpStatus: response.status,
        errorCode: response.status === 401 ? "provider_authentication_failed"
          : response.status === 403 ? "provider_permission_denied"
          : response.status === 429 ? "provider_rate_limited"
          : response.status >= 500 ? "provider_server_error"
          : "provider_request_rejected",
      };
    }

    const payload: unknown = await response.json().catch(() => null);
    const text = provider === "openai" || useGatewayForGemini ? extractOpenAIText(payload) : extractGeminiText(payload);
    if (!text) {
      return { provider, status: "provider_error", httpStatus: 502, errorCode: "empty_provider_response" };
    }

    return { provider, status: "valid", httpStatus: response.status, text };
  } catch (error) {
    return {
      provider,
      status: "network_error",
      httpStatus: null,
      errorCode: error instanceof Error && error.name === "TimeoutError"
        ? "provider_timeout"
        : "provider_connection_failed",
    };
  }
}

export async function generateAssistantResponse(
  input: GenerateAssistantResponseInput,
): Promise<ProviderRouteResult> {
  const fetcher = input.fetcher ?? fetch;
  return routeWithProviderFallback({
    geminiConfigured: Boolean(input.env.geminiApiKey || input.env.aiGatewayApiKey),
    invoke: (provider) => invokeProvider(provider, input, fetcher),
  });
}
