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

  const walletNumber = body && typeof body === "object" && "walletNumber" in body
    ? (body as { walletNumber?: unknown }).walletNumber
    : null;
  if (typeof walletNumber !== "string" || walletNumber.trim().length < 8 || walletNumber.trim().length > 64) {
    return NextResponse.json({ error: "Un numéro de portefeuille valide est obligatoire." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("gdj_lookup_wallet_recipient", {
    p_wallet_number: walletNumber.trim(),
  });
  if (error) {
    if (unavailableSchema(error.code)) {
      return NextResponse.json({ error: "La recherche de destinataire GDJ n'est pas encore activée." }, { status: 503 });
    }
    return NextResponse.json({ error: "Destinataire introuvable ou indisponible." }, { status: 404 });
  }

  return NextResponse.json({ recipient: data }, { headers: { "Cache-Control": "no-store" } });
}
