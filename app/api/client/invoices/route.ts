import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { evaluateGdjInvoicePayment } from "@/lib/merkora-core/gdj-invoice-payment";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le service de facturation GDJ attend la configuration Supabase." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  const [invoiceResult, walletResult, paymentResult] = await Promise.all([
    supabase.from("client_invoices")
      .select("id,invoice_number,description,currency,total_amount,due_date,created_at,gdj_payment_enabled,payment_status,paid_at")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("gdj_get_wallet_summary"),
    supabase.from("gdj_invoice_payments")
      .select("id,invoice_id,payment_reference,amount_gdj,amount_xof,status,created_at,factory_handoff_status,factory_job_id")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (invoiceResult.error || walletResult.error || paymentResult.error) {
    return NextResponse.json({
      error: "La facturation GDJ n'est pas encore activée sur cette base. Les migrations de facturation doivent d'abord être validées et appliquées.",
    }, { status: 503 });
  }

  const availableGdj = Number((walletResult.data as { balance?: { available_gdj?: number } } | null)?.balance?.available_gdj ?? 0);
  if (!Number.isFinite(availableGdj) || availableGdj < 0 || !Number.isSafeInteger(availableGdj * 2)) {
    return NextResponse.json({ error: "Le solde GDJ retourné par le portefeuille est invalide." }, { status: 503 });
  }

  const payments = Array.isArray(paymentResult.data) ? paymentResult.data : [];
  const paymentByInvoice = new Map<string, (typeof payments)[number]>();
  for (const payment of payments) {
    if (!paymentByInvoice.has(String(payment.invoice_id))) paymentByInvoice.set(String(payment.invoice_id), payment);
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
    return {
      ...invoice,
      amountXof,
      amountGdj: amountXof * 4,
      availableGdj,
      paymentEvaluation: evaluation,
      payment: paymentByInvoice.get(String(invoice.id)) ?? null,
    };
  });

  return NextResponse.json({
    wallet: { availableGdj, equivalentXof: availableGdj / 4 },
    invoices,
  }, { headers: { "Cache-Control": "no-store" } });
}
