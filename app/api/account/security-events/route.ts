import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  const { data, error } = await supabase.from("merkora_security_events")
    .select("id,event_type,details,created_at")
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(25);
  if (error) return NextResponse.json({ error: "Impossible de charger l'historique." }, { status: 502 });
  return NextResponse.json({ events: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
