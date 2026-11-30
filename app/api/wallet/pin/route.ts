import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service portefeuille indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  const { data, error } = await supabase.rpc("gdj_wallet_pin_status");
  if (error) return NextResponse.json({ error: "État du code portefeuille indisponible." }, { status: 503 });
  return NextResponse.json({ status: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service portefeuille indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  const values = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const newPin = values.newPin;
  const currentPin = values.currentPin;
  if (typeof newPin !== "string" || !/^[0-9]{6}$/.test(newPin)) {
    return NextResponse.json({ error: "Le nouveau code doit contenir exactement six chiffres." }, { status: 400 });
  }
  if (currentPin !== undefined && currentPin !== null && (typeof currentPin !== "string" || !/^[0-9]{6}$/.test(currentPin))) {
    return NextResponse.json({ error: "Le code actuel doit contenir six chiffres." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("gdj_wallet_set_pin", {
    p_new_pin: newPin,
    p_current_pin: currentPin ?? null,
  });
  if (error) return NextResponse.json({ error: "Impossible d'enregistrer le code portefeuille." }, { status: 409 });
  if (data?.status === "pin_invalid") return NextResponse.json({ error: "Code actuel incorrect ou temporairement verrouillé." }, { status: 403 });
  return NextResponse.json({ status: data?.status ?? "configured" }, { headers: { "Cache-Control": "no-store" } });
}
