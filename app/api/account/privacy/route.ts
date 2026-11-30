import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const [{ data: profile }, { data: closure }] = await Promise.all([
    supabase.from("user_profiles").select("display_name,role,created_at,updated_at").eq("user_id", user.id).maybeSingle(),
    supabase.from("merkora_account_closure_requests").select("id,status,reason,requested_at,resolved_at,admin_note")
      .eq("user_id", user.id).order("requested_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  return NextResponse.json({
    email: user.email ?? null,
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
    displayName: profile?.display_name ?? null,
    role: profile?.role ?? "client",
    providers: (user.identities ?? []).map(identity => ({
      provider: identity.provider,
      createdAt: identity.created_at ?? null,
    })),
    closureRequest: closure ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}
