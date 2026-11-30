import { NextResponse } from "next/server";
import { getMfaProtectedServerUser } from "@/lib/supabase/mfa-protected-user";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await getMfaProtectedServerUser();
  if (!auth.ok) return NextResponse.json({ error: auth.error, code: "code" in auth ? auth.code : undefined }, { status: auth.status });
  const { supabase, user } = auth;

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
