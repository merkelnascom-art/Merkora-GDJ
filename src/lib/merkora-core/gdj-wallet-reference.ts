export const GDJ_WALLET_REFERENCE_PATTERN = /^G[A-F0-9]{5}D[A-F0-9]{4}J$/;

export function isGdjWalletReference(value: string): boolean {\n  return GDJ_WALLET_REFERENCE_PATTERN.test(value.trim().toUpperCase().replace(/\\s+/g, ""));\n}\n\nexport function normalizeGdjWalletReference(value: string): string {
  const normalized = value.trim().toUpperCase().replace(/\s+/g, "");
  if (!GDJ_WALLET_REFERENCE_PATTERN.test(normalized)) {
    throw new Error("Le numéro de portefeuille doit respecter le format GxxxxxDxxxxJ.");
  }
  return normalized;
}
