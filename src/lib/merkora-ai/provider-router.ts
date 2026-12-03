export type MerkoraAIProvider = "openai" | "gemini";

export type ProviderAttemptStatus =
  | "valid"
  | "invalid_key"
  | "permission_denied"
  | "quota_or_rate_limit"
  | "provider_error"
  | "network_error"
  | "not_configured";

export interface ProviderAttempt {
  provider: MerkoraAIProvider;
  status: ProviderAttemptStatus;
  httpStatus: number | null;
  text?: string;
  errorCode?: string;
}

export interface ProviderRouteResult {
  provider: MerkoraAIProvider;
  status: ProviderAttemptStatus;
  httpStatus: number | null;
  text?: string;
  errorCode?: string;
}

export interface ProviderRouterInput {
  invoke: (provider: MerkoraAIProvider) => Promise<ProviderAttempt>;
  geminiConfigured?: boolean;
}

function isTransientFailure(result: ProviderAttempt): boolean {
  if (result.status === "network_error" || result.status === "quota_or_rate_limit" || result.status === "not_configured") {
    return true;
  }

  return result.httpStatus === 408 ||
    (result.httpStatus !== null && result.httpStatus >= 500);
}

function publicResult(
  requestedProvider: MerkoraAIProvider,
  attempt: ProviderAttempt,
): ProviderRouteResult {
  // Reconstruct the response instead of spreading untrusted adapter data:
  // credentials or provider-specific request metadata must never escape.
  return {
    provider: requestedProvider,
    status: attempt.status,
    httpStatus: attempt.httpStatus,
    ...(typeof attempt.text === "string" ? { text: attempt.text } : {}),
    ...(typeof attempt.errorCode === "string" ? { errorCode: attempt.errorCode } : {}),
  };
}

async function attemptProvider(
  provider: MerkoraAIProvider,
  invoke: ProviderRouterInput["invoke"],
): Promise<ProviderAttempt> {
  try {
    const result = await invoke(provider);
    return publicResult(provider, result);
  } catch {
    return {
      provider,
      status: "network_error",
      httpStatus: null,
      errorCode: "provider_connection_failed",
    };
  }
}

/**
 * Calls OpenAI first. Gemini is used only when configured and when the primary
 * provider fails transiently; credential and permission failures stay visible.
 */
export async function routeWithProviderFallback(
  input: ProviderRouterInput,
): Promise<ProviderRouteResult> {
  const primary = await attemptProvider("openai", input.invoke);

  if (
    primary.status === "valid" ||
    !isTransientFailure(primary) ||
    input.geminiConfigured === false
  ) {
    return primary;
  }

  return attemptProvider("gemini", input.invoke);
}
