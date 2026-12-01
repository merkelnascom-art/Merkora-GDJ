import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { fedapayApiBase, unwrapFedaPay } from "@/lib/payments/fedapay";

export const dynamic = "force-dynamic";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function POST(request: NextRequest) {
  const session = await getSupabaseServerClient();
  const admin = adminClient();
  const apiKey = process.env.FEDAPAY_SECRET_KEY || process.env.FEDAPAY_API_KEY;
  if (!session || !admin || !apiKey) {
    return NextResponse.json({ error: "Paiement FedaPay non configuré. Les clés serveur Supabase et FedaPay sont nécessaires." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  if (!user.email) return NextResponse.json({ error: "Une adresse e-mail doit être renseignée sur le compte avant de payer avec FedaPay." }, { status: 400 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données de paiement invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Données de paiement invalides." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const amountXof = Number(input.amountXof);
  const idempotencyKey = String(input.idempotencyKey ?? "");
  if (!Number.isSafeInteger(amountXof) || amountXof < 250 || amountXof > 1_000_000_000 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    return NextResponse.json({ error: "Montant ou clé de paiement invalide." }, { status: 400 });
  }

  const { data: wallet, error: walletError } = await session.from("gdj_wallet_accounts")
    .select("id,wallet_number,status").eq("user_id", user.id).maybeSingle();
  if (walletError || !wallet || wallet.status !== "active") {
    return NextResponse.json({ error: "Portefeuille GDJ introuvable ou indisponible." }, { status: 409 });
  }

  const { data: existing } = await admin.from("gdj_fedapay_checkouts").select("*")
    .eq("user_id", user.id).eq("idempotency_key", idempotencyKey).maybeSingle();
  let reservationId: string;
  if (existing) {
    if (Number(existing.amount_xof) !== amountXof) return NextResponse.json({ error: "Cette clé est déjà associée à un autre montant." }, { status: 409 });
    if (existing.status === "approved") {
      return NextResponse.json({ status: "approved", transactionId: existing.fedapay_transaction_id, alreadyPaid: true });
    }
    if (existing.checkout_url && existing.status === "pending") {
      return NextResponse.json({ checkoutUrl: existing.checkout_url, transactionId: existing.fedapay_transaction_id, replayed: true });
    }
    if (existing.status !== "failed") {
      return NextResponse.json({ error: "Cette demande de paiement est déjà en cours de préparation. Réessaie dans quelques instants." }, { status: 409 });
    }
    const { error: retryError } = await admin.from("gdj_fedapay_checkouts").update({
      status: "creating", fedapay_transaction_id: null, checkout_url: null,
      credit_id: null, settled_at: null, updated_at: new Date().toISOString(),
    }).eq("id", existing.id).eq("status", "failed");
    if (retryError) return NextResponse.json({ error: "Impossible de relancer cette demande de paiement." }, { status: 409 });
    reservationId = existing.id;
  } else {
    const { data: reservation, error: reserveError } = await admin.from("gdj_fedapay_checkouts").insert({
      user_id: user.id, wallet_account_id: wallet.id, amount_xof: amountXof,
      amount_gdj: amountXof * 4, idempotency_key: idempotencyKey, status: "creating",
    }).select("id").single();
    if (reserveError || !reservation) {
      return NextResponse.json({ error: "Impossible de réserver cette demande de paiement. Réessaie avec la même clé." }, { status: 409 });
    }
    reservationId = reservation.id;
  }

  const base = fedapayApiBase();
  const appOrigin = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  if (!appOrigin) {
    await admin.from("gdj_fedapay_checkouts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", reservationId);
    return NextResponse.json({ error: "URL publique MerKora non configurée pour le retour de paiement." }, { status: 503 });
  }
  const callback = new URL("/account/wallet", appOrigin).toString();
  try {
    const createResponse = await fetch(base + "/transactions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "Recharge portefeuille MerKora GDJ",
        amount: amountXof,
        currency: { iso: "XOF" },
        callback_url: callback,
        customer: { email: user.email },
        custom_metadata: { merkora_checkout_id: reservationId, wallet_number: wallet.wallet_number },
      }),
      cache: "no-store",
    });
    const createJson: unknown = await createResponse.json();
    const transaction = unwrapFedaPay<Record<string, unknown>>(createJson);
    const transactionId = transaction?.id === undefined ? "" : String(transaction.id);
    if (!createResponse.ok || !transactionId) throw new Error("FedaPay transaction creation failed");

    const tokenResponse = await fetch(base + "/transactions/" + encodeURIComponent(transactionId) + "/token", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      cache: "no-store",
    });
    const tokenJson: unknown = await tokenResponse.json();
    const token = unwrapFedaPay<Record<string, unknown>>(tokenJson);
    const checkoutUrl = typeof token?.url === "string" ? token.url : "";
    if (!tokenResponse.ok || !/^https:\/\//i.test(checkoutUrl)) throw new Error("FedaPay checkout token generation failed");

    const { error: updateError } = await admin.from("gdj_fedapay_checkouts").update({
      fedapay_transaction_id: transactionId, checkout_url: checkoutUrl, status: "pending", updated_at: new Date().toISOString(),
    }).eq("id", reservationId);
    if (updateError) throw new Error("Unable to persist FedaPay transaction");
    return NextResponse.json({ checkoutUrl, transactionId, replayed: false }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await admin.from("gdj_fedapay_checkouts").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", reservationId);
    return NextResponse.json({ error: "FedaPay n'a pas pu préparer le paiement. Aucun GDJ n'a été crédité." }, { status: 502 });
  }
}
