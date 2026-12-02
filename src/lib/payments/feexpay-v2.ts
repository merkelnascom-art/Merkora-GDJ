export type FeexpayBeninNetwork = "MTN" | "MOOV" | "CELTIIS BJ";
export type FeexpayHistoryType = "PAYIN" | "PAYOUT" | "ALL";
export type FeexpayHistoryStatus = "PENDING" | "SUCCESSFUL" | "FAILED" | "ALL";

const NETWORKS = new Set([
  "ALL", "MTN", "MOOV", "CELTIIS BJ", "CORIS", "BMO", "MTN CI", "MOOV CI",
  "ORANGE CI", "WAVE CI", "DJAMO CI", "MTN CG", "MOOV TG", "TOGOCOM TG",
  "ORANGE SN", "FREE SN", "WAVE SN", "MOOV BF", "ORANGE BF",
]);

const PAYIN_ENDPOINTS: Record<FeexpayBeninNetwork, string> = {
  MTN: "/api/transactions/public/requesttopay/mtn",
  MOOV: "/api/transactions/public/requesttopay/moov",
  "CELTIIS BJ": "/api/transactions/public/requesttopay/celtiis_bj",
};

export function getFeexpayPayinEndpoint(network: FeexpayBeninNetwork): string {
  return PAYIN_ENDPOINTS[network];
}

export function buildFeexpayHistoryRequest(input: {
  start_date: string;
  end_date: string;
  shop: string;
  type?: FeexpayHistoryType;
  status?: FeexpayHistoryStatus;
  reseau?: string;
}) {
  const validDate = (value: string) => {
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!validDate(input.start_date) || !validDate(input.end_date) || !input.shop.trim()) {
    throw new Error("Dates ou boutique FeexPay invalides.");
  }
  const start = Date.parse(input.start_date + "T00:00:00.000Z");
  const end = Date.parse(input.end_date + "T00:00:00.000Z");
  const days = (end - start) / 86_400_000;
  if (days < 0 || days > 30) throw new Error("La période d'historique ne peut pas dépasser 31 jours.");
  const type = input.type ?? "ALL";
  const status = input.status ?? "ALL";
  const reseau = input.reseau ?? "ALL";
  if (!["PAYIN", "PAYOUT", "ALL"].includes(type) ||
      !["PENDING", "SUCCESSFUL", "FAILED", "ALL"].includes(status) ||
      !NETWORKS.has(reseau)) {
    throw new Error("Filtre d'historique FeexPay non pris en charge.");
  }
  return {
    start_date: input.start_date,
    end_date: input.end_date,
    shop: input.shop,
    type,
    status,
    reseau,
  };
}
