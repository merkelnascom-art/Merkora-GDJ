import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyFedaPaySignature } from "./fedapay";

describe("verifyFedaPaySignature", () => {
  it("accepts a valid FedaPay t/s signature over the exact raw payload", () => {
    const payload = JSON.stringify({ name: "transaction.approved", data: { id: 123 } });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const secret = "wh_test_" + randomUUID();
    const signature = createHmac("sha256", secret).update(timestamp + "." + payload).digest("hex");
    expect(verifyFedaPaySignature(payload, `t=${timestamp},s=${signature}`, secret)).toBe(true);
  });

  it("rejects a modified payload", () => {
    const payload = '{"name":"transaction.approved"}';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const secret = "wh_test_secret";
    const signature = createHmac("sha256", secret).update(timestamp + "." + payload).digest("hex");
    expect(verifyFedaPaySignature(payload + " ", `t=${timestamp},s=${signature}`, secret)).toBe(false);
  });

  it("rejects missing, malformed and stale signatures", () => {
    const payload = "{}";
    expect(verifyFedaPaySignature(payload, null, "wh_secret")).toBe(false);
    expect(verifyFedaPaySignature(payload, "invalid", "wh_secret")).toBe(false);
    const timestamp = String(Math.floor(Date.now() / 1000) - 301);
    const signature = createHmac("sha256", "wh_secret").update(timestamp + "." + payload).digest("hex");
    expect(verifyFedaPaySignature(payload, `t=${timestamp},s=${signature}`, "wh_secret")).toBe(false);
  });
});
