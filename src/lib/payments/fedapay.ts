import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyFedaPaySignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header || !secret) return false;
  const parts = new Map<string, string>();
  for (const part of header.split(",")) {
    const index = part.indexOf("=");
    if (index > 0) parts.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  const timestamp = parts.get("t");
  const signature = parts.get("s");
  if (!timestamp || !/^\d+$/.test(timestamp) || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const age = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (!Number.isSafeInteger(age) || age < 0 || age > 300) return false;
  const expected = createHmac("sha256", secret).update(timestamp + "." + rawBody, "utf8").digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function fedapayApiBase(): string {
  return process.env.FEDAPAY_ENVIRONMENT === "live"
    ? "https://api.fedapay.com/v1"
    : "https://sandbox-api.fedapay.com/v1";
}

export function unwrapFedaPay<T extends Record<string, unknown>>(value: unknown): T | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const root = value as Record<string, unknown>;
  for (const key of ["v1/transaction", "transaction", "data"]) {
    const nested = root[key];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) return nested as T;
  }
  return root as T;
}
