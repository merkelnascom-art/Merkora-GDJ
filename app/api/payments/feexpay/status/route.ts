import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[^0-9]/g, "");
  if (/^01\d{8}$/.test(digits)) return "229" + digits;
  if (/^22901\d{8}$/.test(digits)) return digits;
  return null;
}

export async function POST(request: NextRequest) {
  const session = await getSupabaseServerClient();
  const admin = adminClient();
  const apiKey = process.env.FEEXPAY_API_KEY || (process.env.FEEXPAY_API_ID?.startsWith("test_key_") ? process.env.FEEXPAY_API_ID : undefined);
  const feexpayEnv = process.env.FEEXPAY_ENV === "sandbox" ? "sandbox" : "production";
  const apiBase = feexpayEnv === "sandbox" ? "https://sandbox-api.feexpay.me" : "https://api-v2.feexpay.me";
  if (!session || !admin || !apiKey) {
    return NextResponse.json({ error: "Service de vérification FeexPay indisponible." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Données de vérification invalides." }, { status: 400 });
  }

  const payinId = typeof body.payinId === "string" ? body.payinId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payinId)) {
    return NextResponse.json({ error: "Référence de paiement MerKora invalide." }, { status: 400 });
  }

  const { data: payin, error: payinError } = await admin.from("gdj_feexpay_payins")
    .select("id,user_id,purpose,invoice_id,amount_xof,phone_number,feexpay_reference,provider_status,settlement_status")
    .eq("id", payinId).eq("user_id", user.id).maybeSingle();
  if (payinError || !payin) return NextResponse.json({ error: "Paiement introuvable pour ce compte." }, { status: 404 });
  if (!payin.feexpay_reference) {
    return NextResponse.json({
      status: payin.provider_status,
      error: "La référence FeexPay n'est pas encore disponible. Attends la notification ou contacte le support.",
      settlement: payin.settlement_status,
    }, { status: 409 });
  }
  if (payin.settlement_status === "settled") {
    return NextResponse.json({ reference: payin.feexpay_reference, status: "SUCCESSFUL", settlement: "settled", replayed: true });
  }

  let providerResponse: Response;
  try {
    providerResponse = await fetch(
      apiBase + "/api/transactions/public/single/status/" + encodeURIComponent(payin.feexpay_reference),
      {
        method: "GET",
        headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      },
    );
  } catch {
    return NextResponse.json({ error: "Impossible de joindre FeexPay. Réessaie sans relancer le paiement." }, { status: 502 });
  }

  let providerJson: unknown;
  try { providerJson = await providerResponse.json(); } catch {
    return NextResponse.json({ error: "Réponse de statut FeexPay illisible." }, { status: 502 });
  }
  const provider = providerJson && typeof providerJson === "object" && !Array.isArray(providerJson)
    ? providerJson as Record<string, unknown> : {};
  if (!providerResponse.ok) {
    return NextResponse.json({ error: "FeexPay n'a pas pu fournir le statut de cette transaction." }, { status: 502 });
  }

  const providerReference = typeof provider.reference === "string" ? provider.reference : "";
  const providerAmount = Number(provider.amount);
  const providerPhone = normalizePhone(provider.phoneNumber);
  const savedPhone = normalizePhone(payin.phone_number);
  if (providerReference !== payin.feexpay_reference ||
      !Number.isSafeInteger(providerAmount) || providerAmount !== Number(payin.amount_xof) ||
      (providerPhone && savedPhone && providerPhone !== savedPhone)) {
    return NextResponse.json({ error: "Les données de la réponse FeexPay ne correspondent pas au paiement MerKora. Aucun règlement n'a été effectué." }, { status: 409 });
  }

  const rawStatus = String(provider.status ?? provider.responsecode ?? "").trim().toUpperCase();
  const status = rawStatus === "SUCCESSFUL" ? "SUCCESSFUL"
    : rawStatus === "FAILED" ? "FAILED"
    : (rawStatus === "PENDING" || rawStatus === "IN PENDING STATE" || rawStatus.includes("PENDING")) ? "PENDING"
    : null;
  if (!status) {
    return NextResponse.json({ error: "Statut FeexPay inconnu ; aucun règlement automatique n'a été effectué." }, { status: 502 });
  }

  const { data: settlement, error: settlementError } = await admin.rpc("gdj_feexpay_settle_payin", {
    p_payin_id: payin.id,
    p_provider_status: status,
    p_provider_payload: provider,
  });
  if (settlementError) {
    return NextResponse.json({
      reference: payin.feexpay_reference,
      status,
      error: "Le statut fournisseur a été reçu, mais le règlement MerKora nécessite une vérification. Aucun nouvel essai de paiement n'est nécessaire.",
    }, { status: 503 });
  }

  let factoryHandoffStatus: string | null = null;
  if (payin.purpose === "invoice" && status === "SUCCESSFUL" && typeof payin.invoice_id === "string") {
    const { data: handoff, error: handoffError } = await admin.functions.invoke(
      "gdj-factory-handoff-dispatcher", { body: { invoiceId: payin.invoice_id } },
    );
    factoryHandoffStatus = !handoffError && handoff && typeof handoff.status === "string"
      ? handoff.status : "pending_dispatcher_activation";
  }

  return NextResponse.json({
    reference: payin.feexpay_reference,
    status,
    settlement: settlement?.settlement ?? "not_settled",
    result: settlement,
    ...(factoryHandoffStatus ? { factoryHandoffStatus } : {}),
  }, { headers: { "Cache-Control": "no-store" } });
}
