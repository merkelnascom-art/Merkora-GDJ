import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { buildScreenSevenSubmission } from "@/lib/merkora-core/screen-seven-submission";
import type { SolutionProposal } from "@/lib/merkora-core/solution-proposal";
import type { WorkspacePlan } from "@/lib/merkora-core/screen-seven";
import type { ScreenSevenPalette } from "@/lib/merkora-core/screen-seven-visual";
import type { ManagedTariffRule } from "@/lib/merkora-core/tariff-registry";

export const dynamic = "force-dynamic";

const palettes: ScreenSevenPalette[] = ["blue", "violet", "emerald", "amber", "rose", "teal", "slate"];
const devices = ["desktop", "tablet", "mobile"] as const;

function stableRequestId(value: string): string {
  const hex = createHash("sha256").update(value).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const compact = hex.join("");
  return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validProposal(value: unknown): value is SolutionProposal {
  if (!isRecord(value) || !isRecord(value.productProfile)) return false;
  return typeof value.id === "string" &&
    typeof value.projectId === "string" &&
    value.projectId.trim().length >= 3 &&
    value.projectId.length <= 160 &&
    typeof value.title === "string" &&
    typeof value.version === "number" &&
    Number.isSafeInteger(value.version) && value.version > 0 &&
    Array.isArray(value.components) && value.components.length <= 150 &&
    Array.isArray(value.unresolvedPoints) && value.unresolvedPoints.length <= 100 &&
    typeof value.productProfile.projectName === "string";
}

function validPlan(value: unknown): value is WorkspacePlan {
  return isRecord(value) &&
    typeof value.projectName === "string" &&
    typeof value.productTypeId === "string" &&
    typeof value.version === "number" && Number.isSafeInteger(value.version) && value.version > 0 &&
    Array.isArray(value.roles) && value.roles.length > 0 && value.roles.length <= 60 &&
    Array.isArray(value.events) && value.events.length <= 100;
}

export async function GET(request: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion au service de dossiers indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Connecte-toi pour consulter l'état de transmission." }, { status: 401 });

  const params = new URL(request.url).searchParams;
  if (params.get("tariffCatalog") === "1") {
    const { data: activeTariffs, error: activeTariffError } = await supabase.from("pctd_tariff_rules")
      .select("id,label,capability_id,domain_ids,billing_mode,unit_price_xof,unit_label")
      .eq("status", "active")
      .order("label", { ascending: true })
      .limit(5000);
    if (activeTariffError) return NextResponse.json({ error: "Le catalogue tarifaire est momentanément indisponible." }, { status: 503 });
    return NextResponse.json({
      tariffs: (activeTariffs ?? []).map((rule) => ({
        id: rule.id,
        label: rule.label,
        capabilityId: rule.capability_id,
        domainIds: rule.domain_ids ?? [],
        billingMode: rule.billing_mode,
        unitPriceXof: Number(rule.unit_price_xof),
        unitLabel: rule.unit_label,
      })),
    }, { headers: { "Cache-Control": "private, max-age=60" } });
  }
  const projectId = params.get("projectId") ?? "";
  const proposalVersion = Number(params.get("proposalVersion"));
  const workspaceVersion = Number(params.get("workspaceVersion"));
  const palette = params.get("palette") ?? "";
  const device = params.get("device") ?? "";
  if (projectId.trim().length < 3 || projectId.length > 160 ||
      !Number.isSafeInteger(proposalVersion) || proposalVersion < 1 ||
      !Number.isSafeInteger(workspaceVersion) || workspaceVersion < 1 ||
      !palettes.includes(palette as ScreenSevenPalette) ||
      !devices.includes(device as typeof devices[number])) {
    return NextResponse.json({ error: "Référence de dossier invalide." }, { status: 400 });
  }

  const requestId = stableRequestId([
    user.id, projectId, String(proposalVersion), String(workspaceVersion), palette, device,
  ].join(":"));
  const { data, error } = await supabase.from("client_requests")
    .select("id,project_id,project_title,admin_status,created_at,payload")
    .eq("id", requestId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Impossible de consulter l'état de transmission." }, { status: 500 });

  let quotePublication: Record<string, unknown> | null = null;
  if (data) {
    const { data: quoteGroup } = await supabase.from("client_quotes")
      .select("id")
      .eq("request_id", data.id)
      .eq("client_user_id", user.id)
      .maybeSingle();
    if (quoteGroup) {
      const { data: publishedVersion } = await supabase.from("client_quote_versions")
        .select("id,version_number,snapshot,published_at")
        .eq("quote_id", quoteGroup.id)
        .not("published_at", "is", null)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (publishedVersion) {
        const snapshot = isRecord(publishedVersion.snapshot) ? publishedVersion.snapshot : {};
        const quote = isRecord(snapshot.quote) ? snapshot.quote : {};
        quotePublication = {
          status: "published",
          quoteVersionId: publishedVersion.id,
          versionNumber: publishedVersion.version_number,
          publishedAt: publishedVersion.published_at,
          customerTotalXof: quote.customerTotalXof ?? snapshot.customerTotalXof ?? null,
          customerTotalGdj: quote.customerTotalGdj ?? snapshot.customerTotalGdj ?? null,
        };
      }
    }
  }
  const payload = data && isRecord(data.payload) ? data.payload : {};
  return NextResponse.json({
    request: data ? { id: data.id, project_id: data.project_id, project_title: data.project_title, admin_status: data.admin_status, created_at: data.created_at } : null,
    quotePreview: isRecord(payload.pctdQuotePreview) ? payload.pctdQuotePreview : null,
    pricingStatus: isRecord(payload.pctdPreparation) ? payload.pctdPreparation : null,
    quotePublication,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { originHost = ""; }
  if (!originHost || !host || originHost !== host) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 750_000) {
    return NextResponse.json({ error: "Le dossier transmis est trop volumineux. Réduis les éléments importés puis réessaie." }, { status: 413 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Connexion au service de dossiers indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Connecte-toi pour transmettre ton dossier au PCTD." }, { status: 401 });
  }

  // The request payload contains a server-calculated quote snapshot. Insert it
  // with the privileged server client; authenticated clients must not forge it.
  const adminSupabase = getSupabaseAdminClient();
  if (!adminSupabase) {
    return NextResponse.json({ error: "Le service sécurisé de transmission n'est pas configuré pour cet environnement." }, { status: 503 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Les données de validation sont invalides." }, { status: 400 }); }
  if (!isRecord(body)) return NextResponse.json({ error: "Les données de validation sont invalides." }, { status: 400 });

  const { proposal, plan, palette, device } = body;
  if (!validProposal(proposal) || !validPlan(plan) ||
      typeof palette !== "string" || !palettes.includes(palette as ScreenSevenPalette) ||
      typeof device !== "string" || !devices.includes(device as typeof devices[number])) {
    return NextResponse.json({ error: "La proposition, les espaces ou les choix visuels sont incomplets." }, { status: 422 });
  }

  const { data: tariffRows, error: tariffError } = await supabase.from("pctd_tariff_rules")
    .select("id,label,description,capability_id,domain_ids,module_ids,billing_mode,unit_price_xof,unit_label,complexity_multipliers,status,valid_from,valid_until,version,updated_at")
    .eq("status", "active")
    .limit(5000);
  if (tariffError) {
    return NextResponse.json({ error: "Le référentiel tarifaire actif est momentanément indisponible. La maquette n'a pas été transmise." }, { status: 503 });
  }
  const tariffRules: ManagedTariffRule[] = (tariffRows ?? []).map((rule) => ({
    id: rule.id,
    name: rule.label,
    description: rule.description ?? undefined,
    capabilityId: rule.capability_id,
    domainIds: rule.domain_ids ?? undefined,
    moduleIds: rule.module_ids ?? undefined,
    billingMode: rule.billing_mode,
    unitPriceXof: Number(rule.unit_price_xof),
    unitLabel: rule.unit_label,
    complexityMultipliers: rule.complexity_multipliers ?? {},
    status: rule.status,
    validFrom: rule.valid_from ?? undefined,
    validUntil: rule.valid_until ?? undefined,
    version: Number(rule.version),
    updatedAt: rule.updated_at,
  }));

  let submission;
  try {
    submission = buildScreenSevenSubmission({
      proposal,
      plan,
      palette: palette as ScreenSevenPalette,
      device: device as typeof devices[number],
      approvedAt: new Date().toISOString(),
      tariffRules,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Le dossier ne peut pas être validé." }, { status: 422 });
  }

  const idempotencyKey = [
    user.id,
    submission.projectId,
    String(proposal.version),
    String(plan.version),
    palette,
    device,
  ].join(":");
  const requestId = stableRequestId(idempotencyKey);

  const { data, error } = await adminSupabase.from("client_requests").insert({
    id: requestId,
    user_id: user.id,
    user_email: user.email ?? "non-renseigné",
    project_id: submission.projectId,
    project_title: submission.projectTitle,
    payload: submission.payload,
  }).select("id,project_id,project_title,admin_status,created_at").single();

  if (error?.code === "23505") {
    const { data: existing, error: existingError } = await adminSupabase.from("client_requests")
      .select("id,project_id,project_title,admin_status,created_at,payload")
      .eq("id", requestId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!existingError && existing) {
      const { data: quotePublication, error: quotePublicationError } = await supabase.rpc(
        "pctd_publish_auto_quote_from_request",
        { p_request_id: existing.id },
      );
      const existingPayload = isRecord(existing.payload) ? existing.payload : {};
      return NextResponse.json({
        request: { id: existing.id, project_id: existing.project_id, project_title: existing.project_title, admin_status: existing.admin_status, created_at: existing.created_at },
        alreadySubmitted: true,
        quotePreview: isRecord(existingPayload.pctdQuotePreview) ? existingPayload.pctdQuotePreview : null,
        pricingStatus: isRecord(existingPayload.pctdPreparation) ? existingPayload.pctdPreparation : null,
        quotePublication: quotePublicationError
          ? { status: "needs_pricing_review", reason: "La publication automatique nécessite une vérification PCTD." }
          : isRecord(quotePublication) && quotePublication.status === "already_published"
            ? { ...quotePublication, status: "published" }
            : quotePublication,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "Cette version du dossier a déjà été transmise. Actualise le suivi avant de réessayer." }, { status: 409 });
  }

  if (error || !data) {
    const missingSchema = error?.code === "42P01" || error?.code === "PGRST205";
    return NextResponse.json({
      error: missingSchema
        ? "La file de demandes commerciales n'est pas disponible sur cet environnement."
        : "La transmission au PCTD a échoué. Ta maquette reste disponible dans cette session.",
    }, { status: missingSchema ? 503 : 500 });
  }

  const { data: quotePublication, error: quotePublicationError } = await supabase.rpc(
    "pctd_publish_auto_quote_from_request",
    { p_request_id: data.id },
  );

  return NextResponse.json({
    request: data,
    alreadySubmitted: false,
    quotePreview: submission.payload.pctdQuotePreview,
    pricingStatus: submission.payload.pctdPreparation,
    quotePublication: quotePublicationError
      ? { status: "needs_pricing_review", reason: "La publication automatique nécessite une vérification PCTD." }
      : isRecord(quotePublication) && quotePublication.status === "already_published"
        ? { ...quotePublication, status: "published" }
        : quotePublication,
  }, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
