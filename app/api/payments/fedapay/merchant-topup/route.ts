import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { fedapayApiBase, unwrapFedaPay } from "@/lib/payments/fedapay";

export const dynamic = "force-dynamic";

function normalizeName(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, " ").trim();
}

export async function POST(request: NextRequest) {
  const session = await getSupabaseServerClient();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const apiKey = process.env.FEDAPAY_SECRET_KEY || process.env.FEDAPAY_API_KEY;
  if (!session || !url || !serviceKey || !apiKey) {
    return NextResponse.json({ error: "Le rapprochement FedaPay n'est pas configuré sur cet environnement." }, { status: 503 });
  }
  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let input: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    input = value as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Informations de paiement invalides." }, { status: 400 });
  }
  const transactionId = String(input.reference ?? "").trim();
  const payerName = String(input.payerName ?? "").trim();
  if (!transactionId || transactionId.length > 120 || payerName.length < 2 || payerName.length > 160) {
    return NextResponse.json({ error: "Saisis la référence FedaPay et le nom affiché lors du paiement." }, { status: 400 });
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: wallet, error: walletError } = await session.from("gdj_wallet_accounts")
    .select("id,status").eq("user_id", user.id).maybeSingle();
  if (walletError || !wallet || wallet.status !== "active") {
    return NextResponse.json({ error: "Portefeuille GDJ actif introuvable." }, { status: 409 });
  }

  const { data: webhookPayment, error: webhookError } = await admin.from("gdj_fedapay_observed_transactions")
    .select("fedapay_transaction_id,amount_xof,currency,provider_status,provider_payer_name")
    .eq("fedapay_transaction_id", transactionId).maybeSingle();
  if (webhookError) return NextResponse.json({ error: "Le registre des notifications FedaPay est indisponible." }, { status: 503 });
  if (!webhookPayment) return NextResponse.json({ error: "La notification sécurisée FedaPay n'est pas encore arrivée. Patiente quelques secondes puis réessaie.", webhookPending: true }, { status: 409 });

  const providerResponse = await fetch(fedapayApiBase() + "/transactions/" + encodeURIComponent(transactionId), {
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (providerResponse.status === 404) return NextResponse.json({ error: "Référence introuvable chez FedaPay." }, { status: 404 });
  if (!providerResponse.ok) return NextResponse.json({ error: "FedaPay ne peut pas vérifier cette référence pour le moment." }, { status: 502 });
  const providerJson: unknown = await providerResponse.json();
  const transaction = unwrapFedaPay<Record<string, unknown>>(providerJson);
  if (!transaction || String(transaction.id) !== transactionId) {
    return NextResponse.json({ error: "La référence ne correspond pas à une transaction FedaPay valide." }, { status: 400 });
  }
  const status = String(transaction.status ?? "").toLowerCase();
  const amountXof = Number(transaction.amount);
  const currency = transaction.currency && typeof transaction.currency === "object"
    ? String((transaction.currency as Record<string, unknown>).iso ?? "").toUpperCase() : "";
  if (!["approved", "transferred"].includes(status)) {
    return NextResponse.json({ error: "Le paiement n'est pas encore confirmé par FedaPay.", status }, { status: 409 });
  }
  if (!Number.isSafeInteger(amountXof) || amountXof < 250 || currency !== "XOF") {
    return NextResponse.json({ error: "Le montant ou la devise de la transaction est invalide." }, { status: 400 });
  }

  const customer = transaction.customer && typeof transaction.customer === "object"
    ? transaction.customer as Record<string, unknown> : {};
  const providerName = [customer.firstname ?? customer.first_name, customer.lastname ?? customer.last_name].filter(v => typeof v === "string").join(" ").trim()
    || (typeof customer.name === "string" ? customer.name : "");
  if (Number(webhookPayment.amount_xof) !== amountXof || webhookPayment.currency !== "XOF" ||
      webhookPayment.provider_status !== status || normalizeName(String(webhookPayment.provider_payer_name ?? "")) !== normalizeName(providerName)) {
    return NextResponse.json({ error: "Les données du webhook et la transaction FedaPay ne concordent pas. Recharge mise en attente.", manualReview: true }, { status: 409 });
  }
  if (providerName && normalizeName(providerName) !== normalizeName(payerName)) {
    return NextResponse.json({ error: "Le nom saisi ne correspond pas au nom communiqué par FedaPay. Vérifie l'orthographe.", nameMismatch: true }, { status: 409 });
  }
  if (!providerName) {
    return NextResponse.json({ error: "FedaPay n'a pas fourni de nom de payeur vérifiable. La demande doit être examinée par l'administration.", manualReview: true }, { status: 409 });
  }

  const { data, error } = await admin.rpc("gdj_settle_external_fedapay_topup", {
    p_user_id: user.id,
    p_transaction_id: transactionId,
    p_amount_xof: amountXof,
    p_payer_name: payerName,
    p_provider_payer_name: providerName,
  });
  if (error || !data) {
    return NextResponse.json({ error: error?.message?.includes("déjà associée")
      ? "Cette transaction est déjà associée à une autre recharge."
      : "La transaction est vérifiée, mais le crédit GDJ n'a pas pu être finalisé. Contacte le support avec ta référence." }, { status: 409 });
  }
  return NextResponse.json({ settlement: data, amountXof, amountGdj: amountXof * 4 }, { headers: { "Cache-Control": "no-store" } });
}
