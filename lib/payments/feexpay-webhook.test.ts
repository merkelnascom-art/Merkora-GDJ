import { describe, expect, it } from "vitest";
import { verifyFeexpayWebhookSignature } from "./feexpay-webhook";

describe("verifyFeexpayWebhookSignature", () => {
  const secret = "fxp_whsec_test_9vQ2kXr7LmN4pT8wZ1yB6cD3fH5jK0sA";
  const timestamp = "1762790400";
  const deliveryId = "9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d";
  const body = Buffer.from('{"reference":"1e636dff-6b81-499e-bf8b-64b4a07a02a8","status":"SUCCESSFUL","amount":250}', "utf8");
  const signature = "v1=eea4da5dab69a92b2daf07af713c0a474b7bcc1fdaf5b4bea38ff22b63300664";

  it("accepts the official FeexPay V2 test vector", () => {
    expect(verifyFeexpayWebhookSignature(body, {
      timestamp, deliveryId, signature,
    }, [secret], 1762790400)).toBe(true);
  });

  it("accepts either signature during secret rotation", () => {
    expect(verifyFeexpayWebhookSignature(body, {
      timestamp, deliveryId, signature: "v1=" + "0".repeat(64) + "," + signature,
    }, ["old-secret", secret], 1762790400)).toBe(true);
  });

  it("rejects stale, malformed, or modified requests", () => {
    const headers = { timestamp, deliveryId, signature };
    expect(verifyFeexpayWebhookSignature(body, headers, [secret], 1762790701)).toBe(false);
    expect(verifyFeexpayWebhookSignature(Buffer.from(body.toString() + " "), headers, [secret], 1762790400)).toBe(false);
    expect(verifyFeexpayWebhookSignature(body, { ...headers, signature: null }, [secret], 1762790400)).toBe(false);
  });
});
