import { createHmac, timingSafeEqual } from "node:crypto";

export type FeexpayWebhookHeaders = {
  timestamp: string | null;
  deliveryId: string | null;
  signature: string | null;
};

const TOLERANCE_SECONDS = 300;

export function verifyFeexpayWebhookSignature(
  rawBody: Buffer,
  headers: FeexpayWebhookHeaders,
  secrets: string[],
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const { timestamp, deliveryId, signature } = headers;
  if (!timestamp || !/^\\d+$/.test(timestamp) || !deliveryId || !signature || secrets.length === 0) return false;

  const sentAt = Number(timestamp);
  if (!Number.isSafeInteger(sentAt) || Math.abs(nowSeconds - sentAt) > TOLERANCE_SECONDS) return false;

  const candidates = signature.split(",").map((part) => {
    const trimmed = part.trim();
    const match = /^v1=([a-fA-F0-9]{64})$/.exec(trimmed);
    return match?.[1]?.toLowerCase() ?? null;
  }).filter((value): value is string => value !== null);

  if (candidates.length === 0) return false;

  const message = Buffer.concat([
    Buffer.from(timestamp + "." + deliveryId + ".", "utf8"),
    rawBody,
  ]);

  return secrets.some((secret) => {
    if (!secret) return false;
    const expected = createHmac("sha256", secret).update(message).digest();
    return candidates.some((candidate) => {
      const received = Buffer.from(candidate, "hex");
      return received.length === expected.length && timingSafeEqual(received, expected);
    });
  });
}
