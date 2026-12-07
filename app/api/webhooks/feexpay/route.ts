import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { verifyFeexpayWebhookSignature } from "@/lib/payments/feexpay-webhook";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key
    ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[^0-9]/g, "");
  if (/^01\\d{8}$/.test(digits)) return "229" + digits;
  if (/^22901\\d{8}$/.test(digits)) return digits;
  return null;
}

function optionalText(value: unknown, maxLength = 500): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : null;
}

export async function POST(request: NextRequest) {
  const secrets = [
    process.env.FEEXPAY_WEBHOOK_SECRET,
    process.env.FEEXPAY_WEBHOOK_SECRET_PREVIOUS,
  ].filter((value): value is string => Boolean(value));
  const authType = process.env.FEEXPAY_WEBHOOK_AUTH_TYPE === "Basic" ? "Basic" : "Bearer";
  const authValue = process.env.FEEXPAY_WEBHOOK_AUTH_VALUE || process.env.FEEXPAY_WEBHOOK_SECRET || "";
  const admin = adminClient();

  if ((secrets.length === 0 && !authValue) || !admin) {
    return NextResponse.json({ error: "Webhook FeexPay non configuré." }, { status: 503 });
  }

  const rawBody = Buffer.from(await request.arrayBuffer());
  if (rawBody.length === 0 || rawBody.length > 256_000) {
    return NextResponse.json({ error: "Payload vide ou trop volumineux." }, { status: 413 });
  }

  const headers = {
    timestamp: request.headers.get("x-feexpay-timestamp"),
    deliveryId: request.headers.get("x-feexpay-delivery-id"),
    signature: request.headers.get("x-feexpay-signature"),
  };
  const hmacValid = secrets.length > 0 && verifyFeexpayWebhookSignature(rawBody, headers, secrets);
  const authorization = request.headers.get("authorization") ?? "";
  const expectedAuthorization = authValue ? authType + " " + authValue : "";
  const receivedBytes = Buffer.from(authorization, "utf8");
  const expectedBytes = Buffer.from(expectedAuthorization, "utf8");
  const authValid = expectedBytes.length > 0 && receivedBytes.length === expectedBytes.length &&
    timingSafeEqual(receivedBytes, expectedBytes);
  if (!hmacValid && !authValid) {
    return NextResponse.json({ error: "Authentification ou signature FeexPay invalide." }, { status: 401 });
  }

  let event: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    event = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Événement JSON invalide." }, { status: 400 });
  }

  const configuredEnv = process.env.FEEXPAY_ENV === "sandbox" ? "sandbox" : "production";
  const eventEnv = optionalText(event.env, 30)?.toLowerCase() ?? null;
  // Sandbox events are never accepted by a production-configured deployment.
  // When testing against the isolated sandbox, require the explicit env marker.
  if ((configuredEnv === "production" && eventEnv === "sandbox") ||
      (configuredEnv === "sandbox" && eventEnv !== "sandbox") ||
      (eventEnv && eventEnv !== configuredEnv)) {
    return NextResponse.json({
      received: true,
      ignored: true,
      reason: "feexpay_environment_mismatch",
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }

  const headerEvent = optionalText(request.headers.get("x-feexpay-event"), 100)?.toLowerCase() ?? null;
  const historyEvent = headerEvent === "payment_history" ||
    String(event.type ?? "").toUpperCase() === "PAYMENT_HISTORY";
  if (historyEvent) {
    const requestId = optionalText(event.request_id, 160);
    const historyStatus = optionalText(event.status, 40)?.toUpperCase();
    const rowCount = Number(event.row_count ?? 0);
    const resultUrl = optionalText(event.result_url, 2000);
    if (!requestId || historyStatus !== "COMPLETED" || !Number.isSafeInteger(rowCount) || rowCount < 0 ||
        !resultUrl || !resultUrl.startsWith("https://storage.feexpay.me/")) {
      return NextResponse.json({ error: "Résultat d'historique FeexPay invalide." }, { status: 400 });
    }
    const deliveryId = optionalText(request.headers.get("x-feexpay-delivery-id"), 160) ?? "payment_history:" + requestId;
    const { error: historyError } = await admin.from("gdj_feexpay_webhook_events").insert({
      delivery_id: deliveryId,
      reference: "history:" + requestId,
      order_id: requestId,
      event_type: "payment_history",
      status: "COMPLETED",
      amount_xof: 1,
      callback_info: { request_id: requestId, row_count: rowCount, expires_at: event.expires_at ?? null },
      network: "HISTORY",
      provider_date: typeof event.date === "string" && Number.isFinite(Date.parse(event.date))
        ? new Date(event.date).toISOString() : null,
      raw_payload: event,
    });
    const duplicateHistory = historyError?.code === "23505";
    if (historyError && !duplicateHistory) {
      return NextResponse.json({ error: "Résultat d'historique reçu mais impossible à enregistrer." }, { status: 503 });
    }
    return NextResponse.json({
      received: true, recorded: true, duplicate: duplicateHistory,
      requestId, rowCount, event: "payment_history",
    }, { headers: { "Cache-Control": "no-store" } });
  }

  const reference = optionalText(event.reference, 160);
  const status = optionalText(event.status, 40)?.toUpperCase();
  const eventType = optionalText(request.headers.get("x-feexpay-event"), 100) ??
    (status === "SUCCESSFUL" ? "transaction.successful" : status === "FAILED" ? "transaction.failed" : null);
  const amount = Number(event.amount);
  if (!reference || !status || !eventType || !["SUCCESSFUL", "FAILED"].includes(status) || !Number.isSafeInteger(amount) || amount <= 0) {
    return NextResponse.json({ error: "Référence, statut, événement ou montant invalide." }, { status: 400 });
  }
  if (!headers.deliveryId || headers.deliveryId.length > 160) {
    return NextResponse.json({ error: "Identifiant de livraison invalide." }, { status: 400 });
  }

  let callbackInfo: unknown = event.callback_info ?? null;
  if (typeof callbackInfo === "string") {
    try { callbackInfo = callbackInfo ? JSON.parse(callbackInfo) : null; } catch { /* preserve as text below */ }
  }
  const providerDate = optionalText(event.date, 80);
  const parsedProviderDate = providerDate ? new Date(providerDate) : null;

  const { error } = await admin.from("gdj_feexpay_webhook_events").insert({
    delivery_id: headers.deliveryId,
    reference,
    order_id: optionalText(event.order_id, 160),
    event_type: eventType,
    status,
    amount_xof: amount,
    callback_info: callbackInfo,
    first_name: optionalText(event.first_name, 120),
    last_name: optionalText(event.last_name, 120),
    email: optionalText(event.email, 254),
    phone_number: optionalText(event.phoneNumber, 40),
    network: optionalText(event.reseau, 80),
    provider_date: parsedProviderDate && Number.isFinite(parsedProviderDate.getTime())
      ? parsedProviderDate.toISOString() : null,
    reason: optionalText(event.reason, 500),
    raw_payload: event,
  });

  const duplicate = error?.code === "23505";
  if (error && !duplicate) {
    return NextResponse.json({ error: "Notification FeexPay vérifiée mais impossible à enregistrer." }, { status: 503 });
  }

  // Link the provider notification to the exact GDJ Payin reference and amount.
  // This records the provider state but deliberately does not credit a wallet or
  // mark an invoice paid until the provider's dedicated status API is verified.
  const { data: matchingPayin, error: matchError } = await admin.from("gdj_feexpay_payins")
    .select("id,user_id,purpose,invoice_id,amount_xof,phone_number,feexpay_reference")
    .eq("feexpay_reference", reference)
    .maybeSingle();
  if (matchError) {
    return NextResponse.json({ error: "Notification enregistrée, mais rapprochement GDJ indisponible." }, { status: 503 });
  }
  let linked = false;
  if (matchingPayin && Number(matchingPayin.amount_xof) === amount) {
    const { error: updateError } = await admin.from("gdj_feexpay_payins").update({
      provider_status: status,
      provider_message: optionalText(event.reason, 300),
      updated_at: new Date().toISOString(),
    }).eq("id", matchingPayin.id);
    if (updateError) {
      return NextResponse.json({ error: "Notification enregistrée, mais mise à jour du Payin impossible." }, { status: 503 });
    }
    linked = true;
  } else if (typeof callbackInfo === "string") {
    const callbackMatch = callbackInfo.match(/^merkora_feexpay_payin:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i);
    if (callbackMatch) {
      const { data: callbackPayin, error: callbackLookupError } = await admin.from("gdj_feexpay_payins")
        .select("id,amount_xof,feexpay_reference")
        .eq("id", callbackMatch[1])
        .maybeSingle();
      if (callbackLookupError) {
        return NextResponse.json({ error: "Notification enregistrée, mais rapprochement par callback_info indisponible." }, { status: 503 });
      }
      if (callbackPayin && Number(callbackPayin.amount_xof) === amount &&
          (!callbackPayin.feexpay_reference || callbackPayin.feexpay_reference === reference)) {
        const { error: callbackUpdateError } = await admin.from("gdj_feexpay_payins").update({
          feexpay_reference: reference,
          provider_status: status,
          provider_message: optionalText(event.reason, 300),
          updated_at: new Date().toISOString(),
        }).eq("id", callbackPayin.id);
        if (callbackUpdateError) {
          return NextResponse.json({ error: "Notification reçue, mais enregistrement de la référence Payin impossible." }, { status: 503 });
        }
        linked = true;
      }
    }
  }

  let settlementStatus = "awaiting_provider_status_verification";
  let factoryHandoffStatus: string | null = null;
  const apiKey = process.env.FEEXPAY_API_KEY ||
    (process.env.FEEXPAY_API_ID?.startsWith("test_key_") ? process.env.FEEXPAY_API_ID : undefined);
  if (linked && matchingPayin && status === "SUCCESSFUL" && apiKey) {
    const apiBase = configuredEnv === "sandbox"
      ? "https://sandbox-api.feexpay.me" : "https://api-v2.feexpay.me";
    try {
      const providerResponse = await fetch(
        apiBase + "/api/transactions/public/single/status/" + encodeURIComponent(reference),
        {
          method: "GET",
          headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(12_000),
        },
      );
      const providerJson: unknown = await providerResponse.json();
      const provider = providerJson && typeof providerJson === "object" && !Array.isArray(providerJson)
        ? providerJson as Record<string, unknown> : {};
      const providerPhone = normalizePhone(provider.phoneNumber);
      const savedPhone = normalizePhone(matchingPayin.phone_number);
      const providerStatus = String(provider.status ?? provider.responsecode ?? "").trim().toUpperCase();
      if (providerResponse.ok && provider.reference === reference &&
          Number(provider.amount) === amount &&
          (!providerPhone || !savedPhone || providerPhone === savedPhone) &&
          providerStatus === "SUCCESSFUL") {
        const { data: settlement, error: settlementError } = await admin.rpc("gdj_feexpay_settle_payin", {
          p_payin_id: matchingPayin.id,
          p_provider_status: "SUCCESSFUL",
          p_provider_payload: provider,
        });
        if (!settlementError && settlement) {
          settlementStatus = "settled";
          if (matchingPayin.purpose === "invoice" && typeof matchingPayin.invoice_id === "string") {
            const { data: handoff, error: handoffError } = await admin.functions.invoke(
              "gdj-factory-handoff-dispatcher", { body: { invoiceId: matchingPayin.invoice_id } },
            );
            factoryHandoffStatus = !handoffError && handoff && typeof handoff.status === "string"
              ? handoff.status : "pending_dispatcher_activation";
          }
        }
      }
    } catch {
      // The signed webhook is recorded. The authenticated status endpoint can
      // still reconcile the provider transaction without creating a new payin.
    }
  }

  return NextResponse.json({
    received: true,
    recorded: true,
    duplicate,
    linkedToPayin: linked,
    status,
    settlement: settlementStatus,
    ...(factoryHandoffStatus ? { factoryHandoffStatus } : {}),
  }, { headers: { "Cache-Control": "no-store" } });
}
