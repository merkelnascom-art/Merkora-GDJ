import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function allowedOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

function toHalfGdj(value: unknown): number | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1_000_000_000 || !Number.isInteger(value * 2)) return undefined;
  return Math.round(value * 2);
}

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const { data, error } = await supabase.from("merkora_wallet_limits")
    .select("max_single_outflow_half_gdj,daily_outflow_limit_half_gdj,updated_at")
    .eq("user_id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Impossible de charger les plafonds." }, { status: 502 });
  return NextResponse.json({
    maxSingleOutflowGdj: data?.max_single_outflow_half_gdj == null ? null : data.max_single_outflow_half_gdj / 2,
    dailyOutflowLimitGdj: data?.daily_outflow_limit_half_gdj == null ? null : data.daily_outflow_limit_half_gdj / 2,
    updatedAt: data?.updated_at ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest) {
  if (!allowedOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Données invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const single = toHalfGdj(input.maxSingleOutflowGdj);
  const daily = toHalfGdj(input.dailyOutflowLimitGdj);
  if (single === undefined || daily === undefined) {
    return NextResponse.json({ error: "Chaque plafond doit être un montant positif, au maximum 1 milliard GDJ, par pas de 0,5 GDJ. Laisse vide pour ne pas fixer de plafond." }, { status: 400 });
  }

  const { data, error } = await supabase.from("merkora_wallet_limits")
    .upsert({
      user_id: user.id,
      max_single_outflow_half_gdj: single,
      daily_outflow_limit_half_gdj: daily,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" })
    .select("max_single_outflow_half_gdj,daily_outflow_limit_half_gdj,updated_at").single();
  if (error) return NextResponse.json({ error: "Enregistrement des plafonds impossible." }, { status: 502 });
  return NextResponse.json({
    maxSingleOutflowGdj: data.max_single_outflow_half_gdj == null ? null : data.max_single_outflow_half_gdj / 2,
    dailyOutflowLimitGdj: data.daily_outflow_limit_half_gdj == null ? null : data.daily_outflow_limit_half_gdj / 2,
    updatedAt: data.updated_at,
  }, { headers: { "Cache-Control": "no-store" } });
}
