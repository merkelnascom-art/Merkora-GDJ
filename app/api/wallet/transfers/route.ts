import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function unavailableSchema(code?: string) {
  return code === "42883" || code === "42P01" || code === "PGRST202" || code === "PGRST205";
}

export async function POST(request: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le portefeuille cloud attend la configuration de Supabase." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 }); }

  const value = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const walletNumber = value.recipientWalletNumber;
  const amountGdj = value.amountGdj;
  const idempotencyKey = value.idempotencyKey;
  const walletPin = value.walletPin;

  if (typeof walletNumber !== "string" || walletNumber.trim().length < 8 || walletNumber.trim().length > 64) {
    return NextResponse.json({ error: "Le numéro du destinataire est invalide." }, { status: 400 });
  }
  if (typeof amountGdj !== "number" || !Number.isSafeInteger(amountGdj) || amountGdj < 10) {
    return NextResponse.json({ error: "Le montant doit être un nombre entier d'au moins 10 GDJ." }, { status: 400 });
  }
  if (typeof walletPin !== "string" || !/^[0-9]{6}$/.test(walletPin)) {
    return NextResponse.json({ error: "Le code confidentiel du portefeuille doit contenir six chiffres." }, { status: 400 });
  }
  if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 8 || idempotencyKey.trim().length > 160) {
    return NextResponse.json({ error: "Une clé idempotente valide est obligatoire." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("gdj_transfer_gdj", {
    p_recipient_wallet_number: walletNumber.trim(),
    p_amount_gdj: amountGdj,
    p_idempotency_key: idempotencyKey.trim(),
    p_pin: walletPin,
  });
  if (!error && data && typeof data === "object" && (data as Record<string, unknown>).status === "pin_invalid") {
    return NextResponse.json({ error: "Code portefeuille incorrect ou temporairement verrouillé." }, { status: 403 });
  }
  if (error) {
    if (unavailableSchema(error.code)) {
      return NextResponse.json({ error: "Les transferts GDJ ne sont pas encore activés sur cet environnement." }, { status: 503 });
    }
    const safePrefixes = [
      "Le transfert minimum",
      "Le montant du transfert",
      "Le numéro du portefeuille",
      "Portefeuille destinataire",
      "Un transfert GDJ vers soi-même",
      "Cette clé idempotente",
      "Solde GDJ insuffisant",
      "Un des portefeuilles",
    ];
    const message = error.message ?? "";
    const publicMessage = safePrefixes.some(prefix => message.startsWith(prefix))
      ? message
      : "Le transfert GDJ n'a pas pu être effectué.";
    return NextResponse.json({ error: publicMessage }, { status: 400 });
  }

  return NextResponse.json({ transfer: data }, { headers: { "Cache-Control": "no-store" } });
}
