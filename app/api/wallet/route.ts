import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function unavailableSchema(code?: string) {
  return code === "42883" || code === "42P01" || code === "PGRST202" || code === "PGRST205";
}

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le portefeuille cloud attend la configuration de Supabase." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  const { data, error } = await supabase.rpc("gdj_get_wallet_summary");
  if (error) {
    if (unavailableSchema(error.code) || error.message?.includes("Portefeuille GDJ introuvable")) {
      return NextResponse.json({ error: "Le portefeuille GDJ n'est pas encore activé sur cet environnement." }, { status: 503 });
    }
    return NextResponse.json({ error: "Impossible de charger le portefeuille GDJ." }, { status: 500 });
  }

  return NextResponse.json({ wallet: data }, { headers: { "Cache-Control": "no-store" } });
}
