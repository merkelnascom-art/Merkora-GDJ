import { afterEach, describe, expect, it, vi } from "vitest";
import { generateAssistantResponse } from "./provider-client";

const messages = [
  { role: "system" as const, content: "Tu es MerKora AI." },
  { role: "user" as const, content: "Aide-moi à structurer mon projet." },
];

afterEach(() => vi.unstubAllGlobals());

describe("MerKora AI provider client", () => {
  it("generates an answer with OpenAI when the primary provider is healthy", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{ message: { content: "Voici une première structure." } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const result = await generateAssistantResponse({
      messages,
      env: { openaiApiKey: "openai-test-secret", geminiApiKey: "gemini-test-secret" },
      fetcher,
    });

    expect(result.provider).toBe("openai");
    expect(result.status).toBe("valid");
    expect(result.text).toBe("Voici une première structure.");
    expect(JSON.stringify(result)).not.toContain("openai-test-secret");
  });

  it("falls back to Gemini after an OpenAI server error", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "server_error" } }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Réponse Gemini." }] } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const result = await generateAssistantResponse({
      messages,
      env: { openaiApiKey: "openai-test-secret", geminiApiKey: "gemini-test-secret" },
      fetcher,
    });

    expect(result.provider).toBe("gemini");
    expect(result.status).toBe("valid");
    expect(result.text).toBe("Réponse Gemini.");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("returns not_configured without making network requests when no provider key exists", async () => {
    const fetcher = vi.fn();

    const result = await generateAssistantResponse({ messages, env: {}, fetcher });

    expect(result.status).toBe("not_configured");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not hide an invalid OpenAI key by silently trying Gemini", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      error: { code: "invalid_api_key" },
    }), { status: 401 }));

    const result = await generateAssistantResponse({
      messages,
      env: { openaiApiKey: "invalid-key", geminiApiKey: "gemini-test-secret" },
      fetcher,
    });

    expect(result.provider).toBe("openai");
    expect(result.status).toBe("invalid_key");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
