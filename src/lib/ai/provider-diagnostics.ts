export type ProviderDiagnosticStatus =
  | "valid"
  | "invalid_key"
  | "permission_denied"
  | "quota_or_rate_limit"
  | "provider_error";

export function classifyProviderResponse(httpStatus: number): {
  status: ProviderDiagnosticStatus;
  httpStatus: number;
} {
  if (httpStatus >= 200 && httpStatus < 300) {
    return { status: "valid", httpStatus };
  }
  if (httpStatus === 401) {
    return { status: "invalid_key", httpStatus };
  }
  if (httpStatus === 403) {
    return { status: "permission_denied", httpStatus };
  }
  if (httpStatus === 429) {
    return { status: "quota_or_rate_limit", httpStatus };
  }
  return { status: "provider_error", httpStatus };
}
