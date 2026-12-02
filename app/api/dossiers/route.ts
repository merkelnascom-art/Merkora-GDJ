import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

type DossierJourney = "catalogue" | "idp" | "drt";
type DossierInput = { id?: unknown; title?: unknown; journey?: unknown; payload?: unknown; version?: unknown; updatedAt?: unknown };

function isDossierJourney(value: unknown): value is DossierJourney {
  return value === "catalogue" || value === "idp" || value === "drt";
}

function isDossierPayload(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function missingDossierSchema(code?: string) {
  return code === "42703" || code === "42P01" || code === "PGRST204" || code === "PGRST205";
}

async function authenticatedClient() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return { response: NextResponse.json({ error: "Cloud sync is not configured." }, { status: 503 }) };
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  return { supabase, user };
}

export async function GET() {
  const auth = await authenticatedClient();
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.supabase
    .from("user_project_dossiers")
    .select("id,title,journey,payload,version,updated_at")
    .eq("user_id", auth.user.id)
    .is("archived_at", null)
    .order("updated_at", { ascending: false });
  if (error) return NextResponse.json({ error: missingDossierSchema(error.code) ? "La synchronisation cloud attend la migration des dossiers sur cet environnement." : "Unable to load project dossiers." }, { status: missingDossierSchema(error.code) ? 503 : 500 });
  return NextResponse.json({ dossiers: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const auth = await authenticatedClient();
  if ("response" in auth) return auth.response;
  let body: DossierInput;
  try { body = await request.json() as DossierInput; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const version = body.version === undefined ? 1 : body.version;
  const journey = body.journey === undefined ? "drt" : body.journey;
  if (
    typeof body.id !== "string" || !body.id.trim() || body.id.length > 160 ||
    typeof body.title !== "string" || !body.title.trim() ||
    !isDossierPayload(body.payload) ||
    !isDossierJourney(journey) ||
    typeof version !== "number" || !Number.isSafeInteger(version) || version < 1
  ) {
    return NextResponse.json({ error: "A valid dossier id, title, journey, object payload and positive safe integer version are required." }, { status: 400 });
  }

  const { data, error } = await auth.supabase.from("user_project_dossiers").insert({
    id: body.id,
    user_id: auth.user.id,
    title: body.title.slice(0, 160),
    journey,
    payload: body.payload,
    version,
  }).select("id,title,journey,payload,version,updated_at").single();
  if (error?.code === "23505") return NextResponse.json({ error: "This dossier already exists in the cloud. Reload it before updating." }, { status: 409 });
  if (error || !data) return NextResponse.json({ error: missingDossierSchema(error?.code) ? "La synchronisation cloud attend la migration des dossiers sur cet environnement." : "Unable to save this dossier." }, { status: missingDossierSchema(error?.code) ? 503 : 500 });
  return NextResponse.json({ dossier: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await authenticatedClient();
  if ("response" in auth) return auth.response;
  let body: DossierInput & { expectedVersion?: unknown };
  try { body = await request.json() as DossierInput & { expectedVersion?: unknown }; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  if (
    typeof body.id !== "string" || !body.id.trim() || body.id.length > 160 ||
    typeof body.title !== "string" || !body.title.trim() ||
    !isDossierPayload(body.payload) ||
    (body.journey !== undefined && !isDossierJourney(body.journey)) ||
    typeof body.expectedVersion !== "number" || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1 ||
    typeof body.version !== "number" || !Number.isSafeInteger(body.version) || body.version <= body.expectedVersion
  ) {
    return NextResponse.json({ error: "Dossier id, title, object payload, valid journey, expectedVersion and a newer local version are required." }, { status: 400 });
  }

  const update: Record<string, unknown> = {
    title: body.title.slice(0, 160),
    payload: body.payload,
    version: body.version,
    updated_at: new Date().toISOString(),
  };
  if (body.journey !== undefined) update.journey = body.journey;

  let query = auth.supabase.from("user_project_dossiers").update(update)
    .eq("id", body.id).eq("user_id", auth.user.id).eq("version", body.expectedVersion);
  if (body.journey !== undefined) query = query.eq("journey", body.journey);
  const { data, error } = await query
    .select("id,title,journey,payload,version,updated_at").maybeSingle();
  if (error) return NextResponse.json({ error: missingDossierSchema(error.code) ? "La synchronisation cloud attend la migration des dossiers sur cet environnement." : "Unable to update this dossier." }, { status: missingDossierSchema(error.code) ? 503 : 500 });
  if (!data) return NextResponse.json({ error: "This dossier changed elsewhere. Reload it before retrying." }, { status: 409 });
  return NextResponse.json({ dossier: data });
}
