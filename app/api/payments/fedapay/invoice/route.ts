import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { fedapayApiBase, unwrapFedaPay } from "@/lib/payments/fedapay";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const session = await getSupabaseServerClient();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiKey = process.env.FEDAPAY_SECRET_KEY || process.env.FEDAPAY_API_KEY;
  if (!session || !url || !serviceKey || !apiKey) {
    return NextResponse.json({ error: "Le paiement FedaPay des factures n'est pas configuré." }, { status: 503 });
  }
  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let input: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    input = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Données de facture invalides." }, { status: 400 });
  }
  const invoiceId = String(input.invoiceId ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invoiceId)) {
    return NextResponse.json({ error: "Identifiant de facture invalide." }, { status: 400 });
  }

  const { data: invoice, error: invoiceError } = await session.from("client_invoices")
    .select("id,invoice_number,description,currency,total_amount,payment_status,client_user_id")
    .eq("id", invoiceId).eq("client_user_id", user.id).maybeSingle();
  if (invoiceError || !invoice) return NextResponse.json({ error: "Facture introuvable ou non accessible." }, { status: 404 });
  if (invoice.payment_status === "paid") return NextResponse.json({ error: "Cette facture est déjà réglée.", alreadyPaid: true }, { status: 409 });
  if (invoice.payment_status !== "unpaid" || invoice.currency !== "XOF" || !Number.isSafeInteger(Number(invoice.total_amount)) || Number(invoice.total_amount) <= 0) {
    return NextResponse.json({ error: "Cette facture n'est pas payable par FedaPay dans son état actuel." }, { status: 409 });
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: openCheckout } = await admin.from("gdj_fedapay_invoice_checkouts")
    .select("id,fedapay_transaction_id,checkout_url,status")
    .eq("invoice_id", invoiceId).in("status", ["creating", "pending"]).maybeSingle();
  if (openCheckout?.status === "pending" && openCheckout.checkout_url) {
    return NextResponse.json({ checkoutUrl: openCheckout.checkout_url, transactionId: openCheckout.fedapay_transaction_id, replayed: true });
  }
  if (openCheckout?.status === "creating") {
    return NextResponse.json({ error: "La préparation du paiement de cette facture est déjà en cours. Réessaie dans quelques secondes." }, { status: 409 });
  }

  const { data: checkout, error: checkoutError } = await admin.from("gdj_fedapay_invoice_checkouts").insert({
    invoice_id: invoiceId, client_user_id: user.id, amount_xof: Number(invoice.total_amount), status: "creating",
  }).select("id").single();
  if (checkoutError || !checkout) {
    return NextResponse.json({ error: "Une session de paiement existe déjà pour cette facture. Actualise puis réessaie." }, { status: 409 });
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  if (!origin) {
    await admin.from("gdj_fedapay_invoice_checkouts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", checkout.id);
    return NextResponse.json({ error: "URL publique MerKora non configurée." }, { status: 503 });
  }
  try {
    const createResponse = await fetch(fedapayApiBase() + "/transactions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "Règlement facture MerKora " + invoice.invoice_number,
        amount: Number(invoice.total_amount),
        currency: { iso: "XOF" },
        callback_url: new URL("/account/invoices", origin).toString(),
        customer: { email: user.email ?? undefined },
        custom_metadata: { merkora_payment_type: "invoice", merkora_invoice_checkout_id: checkout.id, invoice_id: invoice.id, invoice_number: invoice.invoice_number },
      }),
      cache: "no-store",
    });
    const createJson: unknown = await createResponse.json();
    const transaction = unwrapFedaPay<Record<string, unknown>>(createJson);
    const transactionId = transaction?.id === undefined ? "" : String(transaction.id);
    if (!createResponse.ok || !transactionId) throw new Error("FedaPay transaction creation failed");

    const tokenResponse = await fetch(fedapayApiBase() + "/transactions/" + encodeURIComponent(transactionId) + "/token", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      cache: "no-store",
    });
    const tokenJson: unknown = await tokenResponse.json();
    const token = unwrapFedaPay<Record<string, unknown>>(tokenJson);
    const checkoutUrl = typeof token?.url === "string" ? token.url : "";
    if (!tokenResponse.ok || !/^https:\/\//i.test(checkoutUrl)) throw new Error("FedaPay checkout token generation failed");

    const { error: updateError } = await admin.from("gdj_fedapay_invoice_checkouts").update({
      fedapay_transaction_id: transactionId, checkout_url: checkoutUrl, status: "pending", updated_at: new Date().toISOString(),
    }).eq("id", checkout.id);
    if (updateError) throw new Error("Unable to save FedaPay invoice checkout");
    return NextResponse.json({ checkoutUrl, transactionId }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await admin.from("gdj_fedapay_invoice_checkouts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", checkout.id);
    return NextResponse.json({ error: "FedaPay n'a pas pu préparer le règlement. La facture reste impayée." }, { status: 502 });
  }
}
