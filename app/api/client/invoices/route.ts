import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { evaluateGdjInvoicePayment } from "@/lib/merkora-core/gdj-invoice-payment";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le service de facturation GDJ attend la configuration Supabase." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  // FeexPay's pay-in ledger is intentionally service-role-only. Its optional
  // history must not take down invoice listing or GDJ wallet checkout when the
  // privileged key is unavailable in a Preview environment.
  const admin = adminClient();
  const [invoiceResult, walletResult, paymentResult, handoffResult, fedapayPaymentResult, monnizPaymentResult, monnizRequestResult] = await Promise.all([
    supabase.from("client_invoices")
      .select("id,invoice_number,description,currency,total_amount,due_date,created_at,gdj_payment_enabled,payment_status,paid_at")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("gdj_get_wallet_summary"),
    supabase.from("gdj_invoice_payments")
      .select("id,invoice_id,payment_reference,amount_gdj,amount_xof,status,created_at")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("gdj_factory_handoff_outbox")
      .select("invoice_id,invoice_payment_id,status,factory_job_id")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("gdj_fedapay_invoice_payments")
      .select("id,invoice_id,fedapay_transaction_id,amount_gdj,amount_xof,status,created_at")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("gdj_monniz_invoice_payments")
      .select("id,invoice_id,external_reference,amount_gdj,amount_xof,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("gdj_monniz_payment_requests")
      .select("id,invoice_id,external_reference,payer_name,status,review_note,amount_xof,created_at")
      .eq("user_id", user.id).eq("purpose", "invoice")
      .order("created_at", { ascending: false }).limit(100),
  ]);

  const feexpayPayinResult = admin
    ? await admin.from("gdj_feexpay_payins")
        .select("id,invoice_id,feexpay_reference,amount_xof,provider_status,settlement_status,created_at")
        .eq("user_id", user.id).eq("purpose", "invoice")
        .order("created_at", { ascending: false }).limit(100)
    : { data: [], error: null };

  if (invoiceResult.error || walletResult.error || paymentResult.error || handoffResult.error || fedapayPaymentResult.error || monnizPaymentResult.error || monnizRequestResult.error || feexpayPayinResult.error) {
    return NextResponse.json({
      error: "La facturation GDJ n'est pas encore activée sur cette base. Les migrations de facturation doivent d'abord être validées et appliquées.",
    }, { status: 503 });
  }

  const availableGdj = Number((walletResult.data as { balance?: { available_gdj?: number } } | null)?.balance?.available_gdj ?? 0);
  if (!Number.isFinite(availableGdj) || availableGdj < 0 || !Number.isSafeInteger(availableGdj * 2)) {
    return NextResponse.json({ error: "Le solde GDJ retourné par le portefeuille est invalide." }, { status: 503 });
  }

  const payments = Array.isArray(paymentResult.data) ? paymentResult.data : [];
  const handoffs = Array.isArray(handoffResult.data) ? handoffResult.data : [];
  const paymentIds = payments.map((payment) => String(payment.id));
  const paymentLineResult = paymentIds.length
    ? await supabase.from("gdj_invoice_payment_lines")
        .select("invoice_payment_id,line_index,quote_line_id,label,tariff_rule_id,amount_xof,amount_gdj,payment_reference,created_at")
        .in("invoice_payment_id", paymentIds)
        .order("line_index", { ascending: true })
    : { data: [], error: null };
  if (paymentLineResult.error) {
    return NextResponse.json({
      error: "Le détail des prestations débitées n'est pas encore disponible. Vérifie la migration de paiement ligne par ligne.",
    }, { status: 503 });
  }
  const paymentLines = Array.isArray(paymentLineResult.data) ? paymentLineResult.data : [];
  const linesByPayment = new Map<string, typeof paymentLines>();
  for (const line of paymentLines) {
    const key = String(line.invoice_payment_id);
    linesByPayment.set(key, [...(linesByPayment.get(key) ?? []), line]);
  }
  const handoffByPayment = new Map<string, (typeof handoffs)[number]>();
  const handoffByInvoice = new Map<string, (typeof handoffs)[number]>();
  for (const handoff of handoffs) {
    if (handoff.invoice_payment_id && !handoffByPayment.has(String(handoff.invoice_payment_id))) {
      handoffByPayment.set(String(handoff.invoice_payment_id), handoff);
    }
    if (!handoffByInvoice.has(String(handoff.invoice_id))) {
      handoffByInvoice.set(String(handoff.invoice_id), handoff);
    }
  }
  type InvoicePaymentView = {
    id: string; invoice_id: string; payment_reference: string;
    amount_gdj: number; amount_xof: number; status: string; created_at: string;
    factory_handoff_status: string | null; factory_job_id: string | null;
    lines: typeof paymentLines;
  };
  const paymentByInvoice = new Map<string, InvoicePaymentView>();
  for (const payment of payments) {
    if (!paymentByInvoice.has(String(payment.invoice_id))) {
      const handoff = handoffByPayment.get(String(payment.id));
      paymentByInvoice.set(String(payment.invoice_id), {
        id: String(payment.id), invoice_id: String(payment.invoice_id),
        payment_reference: String(payment.payment_reference),
        amount_gdj: Number(payment.amount_gdj), amount_xof: Number(payment.amount_xof),
        status: String(payment.status), created_at: String(payment.created_at),
        factory_handoff_status: handoff ? String(handoff.status) : null,
        factory_job_id: handoff && typeof handoff.factory_job_id === "string" ? handoff.factory_job_id : null,
        lines: linesByPayment.get(String(payment.id)) ?? [],
      });
    }
  }
  for (const payment of fedapayPaymentResult.data ?? []) {
    if (!paymentByInvoice.has(String(payment.invoice_id))) {
      paymentByInvoice.set(String(payment.invoice_id), {
        id: String(payment.id), invoice_id: String(payment.invoice_id),
        payment_reference: String(payment.fedapay_transaction_id),
        amount_gdj: Number(payment.amount_gdj), amount_xof: Number(payment.amount_xof),
        status: String(payment.status), created_at: String(payment.created_at),
        factory_handoff_status: null, factory_job_id: null, lines: [],
      });
    }
  }

  for (const payment of monnizPaymentResult.data ?? []) {
    if (!paymentByInvoice.has(String(payment.invoice_id))) {
      paymentByInvoice.set(String(payment.invoice_id), {
        id: String(payment.id), invoice_id: String(payment.invoice_id),
        payment_reference: "MONNIZ:" + String(payment.external_reference),
        amount_gdj: Number(payment.amount_gdj), amount_xof: Number(payment.amount_xof),
        status: "paid", created_at: String(payment.created_at),
        factory_handoff_status: null, factory_job_id: null, lines: [],
      });
    }
  }

  const latestFeexpayPayinByInvoice = new Map<string, { id:string; reference:string|null; amount_xof:number; provider_status:string; settlement_status:string; created_at:string }>();
  for (const payin of feexpayPayinResult.data ?? []) {
    const key = String(payin.invoice_id);
    if (!latestFeexpayPayinByInvoice.has(key)) latestFeexpayPayinByInvoice.set(key, { id:String(payin.id), reference:payin.feexpay_reference ? String(payin.feexpay_reference) : null, amount_xof:Number(payin.amount_xof), provider_status:String(payin.provider_status), settlement_status:String(payin.settlement_status), created_at:String(payin.created_at) });
  }

  const latestMonnizRequestByInvoice = new Map<string, (typeof monnizRequestResult.data)[number]>();
  for (const request of monnizRequestResult.data ?? []) {
    const key = String(request.invoice_id);
    if (!latestMonnizRequestByInvoice.has(key)) latestMonnizRequestByInvoice.set(key, request);
  }

  const invoices = (invoiceResult.data ?? []).map((invoice) => {
    const amountXof = Number(invoice.total_amount);
    const enabled = invoice.gdj_payment_enabled === true;
    const paymentStatus = String(invoice.payment_status ?? "unpaid");
    const evaluation = evaluateGdjInvoicePayment({
      invoiceTotalXof: amountXof,
      availableGdj,
      quoteAccepted: enabled,
      invoiceStatus: paymentStatus === "paid" || paymentStatus === "void" ? paymentStatus : "unpaid",
    });
    const invoiceHandoff = handoffByInvoice.get(String(invoice.id));
    const invoicePayment = paymentByInvoice.get(String(invoice.id)) ?? null;
    const factoryHandoffStatus = invoiceHandoff
      ? String(invoiceHandoff.status) : invoicePayment?.factory_handoff_status ?? null;
    const factoryJobId = invoiceHandoff && typeof invoiceHandoff.factory_job_id === "string"
      ? invoiceHandoff.factory_job_id : invoicePayment?.factory_job_id ?? null;
    return {
      ...invoice,
      amountXof,
      amountGdj: amountXof * 4,
      availableGdj,
      paymentEvaluation: evaluation,
      factory_handoff_status: factoryHandoffStatus,
      factory_job_id: factoryJobId,
      payment: invoicePayment ? {
        ...invoicePayment,
        factory_handoff_status: factoryHandoffStatus,
        factory_job_id: factoryJobId,
      } : null,
      monnizPaymentRequest: latestMonnizRequestByInvoice.get(String(invoice.id)) ?? null,
      feexpayPayin: latestFeexpayPayinByInvoice.get(String(invoice.id)) ?? null,
    };
  });

  return NextResponse.json({
    wallet: { availableGdj, equivalentXof: availableGdj / 4 },
    invoices,
  }, { headers: { "Cache-Control": "no-store" } });
}
