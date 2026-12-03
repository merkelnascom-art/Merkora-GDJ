import { describe, expect, it } from "vitest";
import { classifyProviderResponse } from "./provider-diagnostics";

describe("classifyProviderResponse", () => {
  it("marks a successful provider response as valid", () => {
    expect(classifyProviderResponse(200)).toEqual({ status: "valid", httpStatus: 200 });
  });

  it("distinguishes invalid credentials from exhausted quota", () => {
    expect(classifyProviderResponse(401)).toEqual({ status: "invalid_key", httpStatus: 401 });
    expect(classifyProviderResponse(403)).toEqual({ status: "permission_denied", httpStatus: 403 });
    expect(classifyProviderResponse(429)).toEqual({ status: "quota_or_rate_limit", httpStatus: 429 });
  });

  it("does not misreport provider or model errors as invalid credentials", () => {
    expect(classifyProviderResponse(400)).toEqual({ status: "provider_error", httpStatus: 400 });
    expect(classifyProviderResponse(503)).toEqual({ status: "provider_error", httpStatus: 503 });
  });
});
