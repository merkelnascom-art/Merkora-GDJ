import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Purpose = "wallet_topup" | "invoice";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

function normalizeBeninPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[\s().+-]/g, "");
  if (/^01\d{8}$/.test(digits)) return "229" + digits;
  if (/^22901\d{8}$/.test(digits)) return digits;
  return null;
}

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function cleanName(value: unknown, max = 80): string | undefined {
  if (typeof value !== "string") return undefined;
  const result = value.trim().replace(/[^\p{L}\p{M}\s'-]/gu, "").slice(0, max);
  return result || undefined;
}

export async function GET() {
  const session = await getSupabaseServerClient();
  const admin = adminClient();
  if (!session || !admin) return NextResponse.json({ error: "Service FeexPay indisponible." }, { status: 503 });
  const { data: { user }, error } = await session.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  const { data, error: readError } = await admin.from("gdj_feexpay_payins")
    .select("id,feexpay_reference,amount_xof,provider_status,settlement_status,created_at")
    .eq("user_id", user.id).eq("purpose", "wallet_topup")
    .neq("settlement_status", "settled")
    .not("provider_status", "in", '("FAILED","REQUEST_FAILED")')
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (readError) return NextResponse.json({ error: "Impossible de charger le suivi FeexPay." }, { status: 503 });
  return NextResponse.json({
    payin: data ? {
      payinId: data.id,
      reference: data.feexpay_reference,
      amountXof: Number(data.amount_xof),
      status: data.provider_status,
      settlement: data.settlement_status,
    } : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const session = await getSupabaseServerClient();
  const admin = adminClient();
  const apiKey = process.env.FEEXPAY_API_KEY;
  const shop = process.env.FEEXPAY_SHOP_ID;

  if (!session || !admin) return NextResponse.json({ error: "Service de paiement indisponible." }, { status: 503 });
  if (!apiKey || !shop) return NextResponse.json({ error: "FeexPay n'est pas encore configuré côté serveur." }, { status: 503 });

  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let input: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    input = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Données de paiement invalides." }, { status: 400 });
  }

  const purpose: Purpose = input.purpose === "invoice" ? "invoice" : "wallet_topup";
  const amountXof = Number(input.amountXof);
  const phoneNumber = normalizeBeninPhone(input.phoneNumber);
  const idempotencyKey = input.idempotencyKey;
  const invoiceId = purpose === "invoice" ? input.invoiceId : null;

  if (!Number.isSafeInteger(amountXof) || amountXof < (purpose === "wallet_topup" ? 250 : 100) || amountXof > 1_000_000_000 ||
      !phoneNumber || !validUuid(idempotencyKey) || (purpose === "invoice" && !validUuid(invoiceId))) {
    return NextResponse.json({ error: "Montant minimum 250 FCFA pour une recharge GDJ (100 FCFA pour une facture), numéro béninois ou clé de paiement invalide." }, { status: 400 });
  }

  let walletAccountId: string | null = null;
  let amountGdj: number | null = null;
  let description = "Recharge portefeuille MerKora GDJ";
  if (purpose === "wallet_topup") {
    const { data: wallet, error } = await session.from("gdj_wallet_accounts")
      .select("id,status").eq("user_id", user.id).maybeSingle();
    if (error || !wallet || wallet.status !== "active") {
      return NextResponse.json({ error: "Portefeuille GDJ introuvable ou indisponible." }, { status: 409 });
    }
    walletAccountId = wallet.id;
    amountGdj = amountXof * 4;
  } else {
    const { data: invoice, error } = await session.from("client_invoices")
      .select("id,invoice_number,total_amount,currency,payment_status")
      .eq("id", invoiceId as string).eq("client_user_id", user.id).maybeSingle();
    if (error || !invoice) return NextResponse.json({ error: "Facture introuvable ou non accessible." }, { status: 404 });
    if (invoice.payment_status !== "unpaid" || invoice.currency !== "XOF" ||
        !Number.isSafeInteger(Number(invoice.total_amount)) || Number(invoice.total_amount) !== amountXof) {
      return NextResponse.json({ error: "Le montant doit correspondre exactement au solde impayé de la facture en XOF." }, { status: 409 });
    }
    description = "Reglement facture MerKora " + String(invoice.invoice_number ?? "");
  }

  const { data: existing } = await admin.from("gdj_feexpay_payins").select("*")
    .eq("user_id", user.id).eq("idempotency_key", idempotencyKey).maybeSingle();
  if (existing) {
    if (Number(existing.amount_xof) !== amountXof || existing.purpose !== purpose ||
        (purpose === "invoice" && existing.invoice_id !== invoiceId)) {
      return NextResponse.json({ error: "Cette clé d'idempotence est déjà utilisée pour une autre opération." }, { status: 409 });
    }
    if (existing.feexpay_reference && ["PENDING", "SUCCESSFUL", "FAILED"].includes(existing.provider_status)) {
      return NextResponse.json({
        reference: existing.feexpay_reference, status: existing.provider_status,
        amountXof: Number(existing.amount_xof), replayed: true,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "Cette demande est en préparation ou doit être rapprochée avant toute nouvelle tentative." }, { status: 409 });
  }

  const { data: payin, error: reserveError } = await admin.from("gdj_feexpay_payins").insert({
    user_id: user.id, purpose, wallet_account_id: walletAccountId, invoice_id: invoiceId,
    amount_xof: amountXof, amount_gdj: amountGdj, phone_number: phoneNumber,
    idempotency_key: idempotencyKey, provider_status: "CREATING",
  }).select("id").single();
  if (reserveError || !payin) {
    return NextResponse.json({ error: "Impossible de réserver cette demande de paiement. Réessaie avec la même clé." }, { status: 409 });
  }

  try {
    const callbackInfo = "merkora_feexpay_payin:" + payin.id;
    const response = await fetch("https://api-v2.feexpay.me/api/transactions/public/requesttopay/mtn", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumber, amount: amountXof, shop,
        first_name: cleanName(input.firstName),
        last_name: cleanName(input.lastName),
        description: description.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120),
        callback_info: callbackInfo,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const providerJson: unknown = await response.json();
    const provider = providerJson && typeof providerJson === "object" && !Array.isArray(providerJson)
      ? providerJson as Record<string, unknown> : {};
    const reference = typeof provider.reference === "string" ? provider.reference : "";
    const providerStatus = typeof provider.status === "string" ? provider.status.toUpperCase() : "";
    if (!response.ok || !reference || !["PENDING", "SUCCESSFUL", "FAILED"].includes(providerStatus)) {
      await admin.from("gdj_feexpay_payins").update({
        provider_status: "REQUEST_FAILED",
        provider_message: "FeexPay request rejected or malformed response",
        provider_response: providerJson,
        updated_at: new Date().toISOString(),
      }).eq("id", payin.id);
      return NextResponse.json({ error: "FeexPay n'a pas accepté la demande. Aucun portefeuille ni facture n'a été crédité." }, { status: 502 });
    }

    const { error: updateError } = await admin.from("gdj_feexpay_payins").update({
      feexpay_reference: reference,
      provider_status: providerStatus,
      provider_message: typeof provider.message === "string" ? provider.message.slice(0, 300) : null,
      provider_response: providerJson,
      updated_at: new Date().toISOString(),
    }).eq("id", payin.id);
    if (updateError) {
      return NextResponse.json({ error: "La demande FeexPay a été acceptée, mais son enregistrement GDJ doit être vérifié par le support." }, { status: 503 });
    }

    return NextResponse.json({
      reference, status: providerStatus, message: typeof provider.message === "string" ? provider.message : "Accepted",
      amountXof, phoneNumber, purpose, payinId: payin.id,
      settlement: "awaiting_verified_final_status",
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    await admin.from("gdj_feexpay_payins").update({
      provider_status: "REQUEST_UNKNOWN",
      provider_message: "Network timeout or invalid provider response; reconcile before retry",
      updated_at: new Date().toISOString(),
    }).eq("id", payin.id);
    return NextResponse.json({
      error: "La réponse FeexPay n'a pas pu être confirmée. Ne relance pas avec une nouvelle clé : la demande doit d'abord être rapprochée.",
      payinId: payin.id,
    }, { status: 504 });
  }
}
