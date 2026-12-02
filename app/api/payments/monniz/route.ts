import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de paiement indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    body = value as Record<string, unknown>;
  } catch { return NextResponse.json({ error: "Informations Monniz invalides." }, { status: 400 }); }
  const purpose = body.purpose === "invoice" ? "invoice" : "wallet_topup";
  const amountXof = Number(body.amountXof);
  const payerName = String(body.payerName ?? "").trim();
  const reference = String(body.reference ?? "").trim();
  const invoiceId = purpose === "invoice" ? String(body.invoiceId ?? "") : null;
  const idempotencyKey = String(body.idempotencyKey ?? "");
  if (!Number.isSafeInteger(amountXof) || amountXof < 250 || amountXof > 1_000_000_000 ||
      payerName.length < 2 || payerName.length > 160 || reference.length < 3 || reference.length > 200 ||
      !/^[0-9a-f-]{36}$/i.test(idempotencyKey) ||
      (purpose === "invoice" && !/^[0-9a-f-]{36}$/i.test(invoiceId ?? ""))) {
    return NextResponse.json({ error: "Montant, nom, référence ou identifiant invalide." }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("gdj_submit_monniz_payment", {
    p_purpose: purpose, p_amount_xof: amountXof, p_payer_name: payerName,
    p_external_reference: reference, p_idempotency_key: idempotencyKey,
    p_invoice_id: invoiceId,
  });
  if (error || !data) return NextResponse.json({ error: error?.message ?? "La demande Monniz n'a pas pu être enregistrée." }, { status: 409 });
  return NextResponse.json({ request: data, status: "pending_review", amountXof, amountGdj: amountXof * 4 }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
