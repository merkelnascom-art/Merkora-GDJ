import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { fedapayApiBase, unwrapFedaPay, verifyFedaPaySignature } from "@/lib/payments/fedapay";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function POST(request: NextRequest) {
  const secret = process.env.FEDAPAY_WEBHOOK_SECRET;
  const admin = adminClient();
  if (!secret || !admin || !(process.env.FEDAPAY_SECRET_KEY || process.env.FEDAPAY_API_KEY)) {
    return NextResponse.json({ error: "Webhook FedaPay non configuré." }, { status: 503 });
  }

  const rawBody = await request.text();
  if (rawBody.length > 256_000) return NextResponse.json({ error: "Payload trop volumineux." }, { status: 413 });
  if (!verifyFedaPaySignature(rawBody, request.headers.get("x-fedapay-signature"), secret)) {
    return NextResponse.json({ error: "Signature FedaPay invalide." }, { status: 401 });
  }

  let event: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    event = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Événement JSON invalide." }, { status: 400 });
  }

  const eventName = typeof event.name === "string" ? event.name : "";
  // Customer and unrelated account events are valid FedaPay events, but do not settle wallet top-ups.
  if (!eventName.startsWith("transaction.")) {
    return NextResponse.json({ received: true, ignored: true }, { headers: { "Cache-Control": "no-store" } });
  }
  const eventData = event.entity && typeof event.entity === "object"
    ? event.entity as Record<string, unknown>
    : event.data && typeof event.data === "object" ? event.data as Record<string, unknown> : {};
  const transactionId = eventData.id === undefined ? "" : String(eventData.id);
  if (!transactionId) return NextResponse.json({ error: "Identifiant de transaction absent." }, { status: 400 });

  // We never trust the status or amount carried by the webhook alone.
  const response = await fetch(fedapayApiBase() + "/transactions/" + encodeURIComponent(transactionId), {
    headers: { Authorization: "Bearer " + (process.env.FEDAPAY_SECRET_KEY || process.env.FEDAPAY_API_KEY), "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) return NextResponse.json({ error: "Vérification de la transaction impossible." }, { status: 502 });
  const providerJson: unknown = await response.json();
  const transaction = unwrapFedaPay<Record<string, unknown>>(providerJson);
  if (!transaction || String(transaction.id) !== transactionId) return NextResponse.json({ error: "Transaction FedaPay incohérente." }, { status: 400 });

  const status = String(transaction.status ?? "").toLowerCase();
  const amount = Number(transaction.amount);
  const currency = transaction.currency && typeof transaction.currency === "object"
    ? String((transaction.currency as Record<string, unknown>).iso ?? "").toUpperCase()
    : "";
  if (status === "approved" || status === "transferred") {
    if (!Number.isSafeInteger(amount) || currency !== "XOF") {
      return NextResponse.json({ error: "Montant ou devise FedaPay invalide (XOF attendu)." }, { status: 400 });
    }
    const customer = transaction.customer && typeof transaction.customer === "object"
      ? transaction.customer as Record<string, unknown> : {};
    const providerPayerName = [customer.firstname ?? customer.first_name, customer.lastname ?? customer.last_name]
      .filter(value => typeof value === "string").join(" ").trim()
      || (typeof customer.name === "string" ? customer.name : null);
    const { error: observedError } = await admin.from("gdj_fedapay_observed_transactions").upsert({
      fedapay_transaction_id: transactionId,
      amount_xof: amount,
      currency,
      provider_status: status,
      provider_payer_name: providerPayerName,
      observed_at: new Date().toISOString(),
    }, { onConflict: "fedapay_transaction_id" });
    if (observedError) return NextResponse.json({ error: "La notification FedaPay vérifiée n'a pas pu être enregistrée." }, { status: 503 });
    const metadataValue = transaction.custom_metadata ?? transaction.metadata;
    const metadata = metadataValue && typeof metadataValue === "object"
      ? metadataValue as Record<string, unknown> : {};
    if (metadata.merkora_payment_type === "invoice" && typeof metadata.merkora_invoice_checkout_id === "string") {
      const { data, error } = await admin.rpc("gdj_settle_fedapay_invoice_payment", {
        p_checkout_id: metadata.merkora_invoice_checkout_id,
        p_transaction_id: transactionId,
        p_amount_xof: amount,
      });
      if (error || !data) return NextResponse.json({ error: "Le règlement de la facture MerKora n'a pas pu être confirmé." }, { status: 409 });
      const invoiceId = typeof metadata.invoice_id === "string"
        ? metadata.invoice_id
        : data && typeof data === "object" && "invoice_id" in data && typeof data.invoice_id === "string"
          ? data.invoice_id : null;
      let factoryHandoffStatus = "pending_dispatcher_activation";
      if (invoiceId) {
        const { data: handoff, error: handoffError } = await admin.functions.invoke(
          "gdj-factory-handoff-dispatcher", { body: { invoiceId } },
        );
        if (!handoffError && handoff && typeof handoff.status === "string") {
          factoryHandoffStatus = handoff.status;
        }
      }
      return NextResponse.json({
        received: true, paymentType: "invoice", settlement: data,
        factoryHandoffStatus,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    const { data: walletCheckout, error: walletCheckoutError } = await admin.from("gdj_fedapay_checkouts")
      .select("id").eq("fedapay_transaction_id", transactionId).maybeSingle();
    if (walletCheckoutError) return NextResponse.json({ error: "Impossible de rapprocher la recharge GDJ." }, { status: 503 });
    if (!walletCheckout) {
      // Merchant POS QR/USSD payments have no pre-created checkout. Record the signed,
      // provider-verified transaction; the authenticated customer must claim its reference.
      return NextResponse.json({ received: true, paymentType: "merchant_reference_pending" }, { headers: { "Cache-Control": "no-store" } });
    }
    const { data, error } = await admin.rpc("gdj_settle_fedapay_wallet_topup", {
      p_fedapay_transaction_id: transactionId, p_amount_xof: amount,
    });
    if (error || !data) return NextResponse.json({ error: "Le règlement GDJ n'a pas pu être confirmé." }, { status: 409 });
    return NextResponse.json({ received: true, paymentType: "wallet_topup", settlement: data }, { headers: { "Cache-Control": "no-store" } });
  }

  if (["declined", "canceled", "refunded"].includes(status)) {
    await admin.from("gdj_fedapay_checkouts").update({
      status, updated_at: new Date().toISOString(),
    }).eq("fedapay_transaction_id", transactionId).neq("status", "approved");
    await admin.from("gdj_fedapay_invoice_checkouts").update({
      status: status === "refunded" ? "failed" : status, updated_at: new Date().toISOString(),
    }).eq("fedapay_transaction_id", transactionId).neq("status", "paid");
  }
  // A pending event is acknowledged but never credits a wallet.
  return NextResponse.json({ received: true, status }, { headers: { "Cache-Control": "no-store" } });
}
