import { describe, expect, it, vi } from "vitest";
import { routeWithProviderFallback } from "./provider-router";

describe("MerKora AI provider routing", () => {
  it("uses OpenAI first and does not call Gemini after a successful response", async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ provider: "openai", status: "valid", httpStatus: 200, text: "OK" });

    const result = await routeWithProviderFallback({ invoke });

    expect(result.provider).toBe("openai");
    expect(result.status).toBe("valid");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("uses Gemini after a transient OpenAI failure", async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ provider: "openai", status: "network_error", httpStatus: null })
      .mockResolvedValueOnce({ provider: "gemini", status: "valid", httpStatus: 200, text: "OK" });

    const result = await routeWithProviderFallback({ invoke });

    expect(result.provider).toBe("gemini");
    expect(result.status).toBe("valid");
    expect(invoke.mock.calls.map(([provider]) => provider)).toEqual(["openai", "gemini"]);
  });

  it("does not silently fall back after an invalid OpenAI key", async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ provider: "openai", status: "invalid_key", httpStatus: 401 });

    const result = await routeWithProviderFallback({ invoke });

    expect(result.provider).toBe("openai");
    expect(result.status).toBe("invalid_key");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("uses Gemini when OpenAI is not configured and Gemini is available", async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ provider: "openai", status: "not_configured", httpStatus: null })
      .mockResolvedValueOnce({ provider: "gemini", status: "valid", httpStatus: 200, text: "OK" });

    const result = await routeWithProviderFallback({ invoke, geminiConfigured: true });

    expect(result.provider).toBe("gemini");
    expect(result.status).toBe("valid");
    expect(invoke.mock.calls.map(([provider]) => provider)).toEqual(["openai", "gemini"]);
  });

  it("does not call an unconfigured Gemini provider", async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({ provider: "openai", status: "network_error", httpStatus: null });

    const result = await routeWithProviderFallback({ invoke, geminiConfigured: false });

    expect(result.status).toBe("network_error");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("does not expose provider credentials in the returned result", async () => {
    const invoke = vi.fn()
      .mockResolvedValueOnce({
        provider: "openai",
        status: "valid",
        httpStatus: 200,
        text: "OK",
        apiKey: "must-not-escape",
      });

    const result = await routeWithProviderFallback({ invoke });

    expect(JSON.stringify(result)).not.toContain("must-not-escape");
  });
});
