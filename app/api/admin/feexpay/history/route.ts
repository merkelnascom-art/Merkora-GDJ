import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isMerkoraAdminEmail } from "@/lib/supabase/admin-constants";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { buildFeexpayHistoryRequest } from "@/lib/payments/feexpay-v2";

export const dynamic = "force-dynamic";

function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

async function requireAdmin() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { response: NextResponse.json({ error: "Service d'administration indisponible." }, { status: 503 }) };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Authentification requise." }, { status: 401 }) };
  if (!isMerkoraAdminEmail(user.email)) return { response: NextResponse.json({ error: "Accès administrateur refusé." }, { status: 403 }) };
  const apiKey = process.env.FEEXPAY_API_KEY || (process.env.FEEXPAY_API_ID?.startsWith("test_key_") ? process.env.FEEXPAY_API_ID : undefined);
  const shop = process.env.FEEXPAY_SHOP_ID;
  if (!apiKey || !shop) return { response: NextResponse.json({ error: "Identifiants FeexPay non configurés sur cet environnement." }, { status: 503 }) };
  return { user, apiKey, shop };
}

function apiBase() {
  return process.env.FEEXPAY_ENV === "sandbox" ? "https://sandbox-api.feexpay.me" : "https://api-v2.feexpay.me";
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  let input: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    input = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Filtres d'historique invalides." }, { status: 400 });
  }

  let filters: ReturnType<typeof buildFeexpayHistoryRequest>;
  try {
    filters = buildFeexpayHistoryRequest({
      start_date: String(input.start_date ?? ""),
      end_date: String(input.end_date ?? ""),
      shop: auth.shop,
      type: input.type === "PAYIN" || input.type === "PAYOUT" ? input.type : "ALL",
      status: ["PENDING", "SUCCESSFUL", "FAILED"].includes(String(input.status)) ? input.status as "PENDING" | "SUCCESSFUL" | "FAILED" : "ALL",
      reseau: typeof input.reseau === "string" ? input.reseau : "ALL",
    });
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : "Filtres invalides." }, { status: 400 });
  }

  const mode = input.mode === "async" ? "async" : "direct";
  const endpoint = mode === "async" ? "/api/transactions/history/async" : "/api/transactions/history";
  let response: Response;
  try {
    response = await fetch(apiBase() + endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + auth.apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(filters),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return NextResponse.json({ error: "Impossible de joindre FeexPay pour récupérer l'historique." }, { status: 502 });
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    return NextResponse.json({
      error: detail.message ?? detail.error ?? "FeexPay a refusé la demande d'historique.",
      code: detail.code ?? null,
    }, { status: response.status === 409 ? 409 : 502 });
  }
  return NextResponse.json({ mode, ...((payload && typeof payload === "object") ? payload as Record<string, unknown> : { data: payload }) }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  const requestId = request.nextUrl.searchParams.get("requestId");
  const db = adminDb();
  if (!db) return NextResponse.json({ error: "Base de données indisponible." }, { status: 503 });

  if (requestId) {
    if (!/^[a-zA-Z0-9_-]{8,160}$/.test(requestId)) {
      return NextResponse.json({ error: "Identifiant de demande invalide." }, { status: 400 });
    }
    let response: Response;
    try {
      response = await fetch(apiBase() + "/api/transactions/history/async/" + encodeURIComponent(requestId), {
        headers: { Authorization: "Bearer " + auth.apiKey, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      return NextResponse.json({ error: "Impossible de joindre FeexPay pour suivre cette demande." }, { status: 502 });
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) return NextResponse.json({ error: "FeexPay n'a pas pu fournir le statut de l'historique.", details: payload }, { status: 502 });
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  }

  const { data, error } = await db.from("gdj_feexpay_webhook_events")
    .select("id,reference,order_id,status,callback_info,provider_date,raw_payload,received_at")
    .eq("event_type", "payment_history")
    .order("received_at", { ascending: false })
    .limit(20);
  if (error) return NextResponse.json({ error: "Impossible de charger les historiques FeexPay reçus." }, { status: 503 });
  return NextResponse.json({
    histories: (data ?? []).map((row) => {
      const payload = row.raw_payload && typeof row.raw_payload === "object" ? row.raw_payload as Record<string, unknown> : {};
      return {
        requestId: row.order_id,
        status: row.status,
        rowCount: Number(payload.row_count ?? 0),
        resultFormat: payload.result_format ?? "json",
        resultUrl: payload.result_url ?? null,
        expiresAt: payload.expires_at ?? null,
        date: row.provider_date ?? row.received_at,
        data: Array.isArray(payload.data) ? payload.data : [],
      };
    }),
  }, { headers: { "Cache-Control": "no-store" } });
}
