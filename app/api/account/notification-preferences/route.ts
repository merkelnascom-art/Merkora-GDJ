import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeNotificationPreferences } from "@/lib/merkora-core/notification-preferences";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const { data, error } = await supabase.from("merkora_notification_preferences")
    .select("preferences,updated_at").eq("user_id", user.id).maybeSingle();
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json({ error: missing ? "Les préférences attendent l'activation de la migration sur cet environnement." : "Impossible de charger les préférences." }, { status: missing ? 503 : 502 });
  }
  return NextResponse.json({
    preferences: normalizeNotificationPreferences(data?.preferences),
    updatedAt: data?.updated_at ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    if (!origin || !host || new URL(origin).host !== host) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body) || !("preferences" in body)) {
    return NextResponse.json({ error: "Préférences manquantes." }, { status: 400 });
  }
  const preferences = normalizeNotificationPreferences((body as { preferences: unknown }).preferences);
  const { data, error } = await supabase.from("merkora_notification_preferences")
    .upsert({ user_id: user.id, preferences, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
    .select("preferences,updated_at").single();
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json({ error: missing ? "La migration des préférences n'est pas encore activée sur cet environnement." : "Enregistrement impossible." }, { status: missing ? 503 : 502 });
  }
  return NextResponse.json({ preferences: normalizeNotificationPreferences(data.preferences), updatedAt: data.updated_at }, { headers: { "Cache-Control": "no-store" } });
}
