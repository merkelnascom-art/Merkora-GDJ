import { NextResponse } from "next/server";
import { getMfaProtectedServerUser } from "@/lib/supabase/mfa-protected-user";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await getMfaProtectedServerUser();
  if (!auth.ok) return NextResponse.json({ error: auth.error, code: "code" in auth ? auth.code : undefined }, { status: auth.status });
  const { supabase, user } = auth;
  const { data, error } = await supabase.from("merkora_security_events")
    .select("id,event_type,details,created_at")
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(25);
  if (error) return NextResponse.json({ error: "Impossible de charger l'historique." }, { status: 502 });
  return NextResponse.json({ events: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
