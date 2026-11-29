import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Le service de devis n'est pas configuré." }, { status: 503 });

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const [versions, decisions] = await Promise.all([
    supabase.from("client_quote_versions")
      .select("id,quote_id,client_user_id,version_number,snapshot,currency,total_amount,valid_until,published_at,created_at")
      .eq("client_user_id", user.id)
      .not("published_at", "is", null)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("client_quote_decisions")
      .select("id,quote_version_id,decision,message,created_at")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (versions.error || decisions.error) {
    return NextResponse.json({ error: "Impossible de charger les devis publiés." }, { status: 502 });
  }

  return NextResponse.json({
    versions: versions.data ?? [],
    decisions: decisions.data ?? [],
  }, { headers: { "Cache-Control": "no-store" } });
}
