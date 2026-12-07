import { NextResponse, type NextRequest } from "next/server";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> },
) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    if (!origin || !host || new URL(origin).host !== host) {
      return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  await requireMerkoraAdmin();
  const { projectId } = await context.params;
  if (!/^[A-Za-z0-9_-]{3,160}$/.test(projectId)) {
    return NextResponse.json({ error: "Identifiant projet invalide." }, { status: 400 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Référence du travail invalide." }, { status: 400 });
  }
  const jobId = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).jobId : null;
  if (!isUuid(jobId)) {
    return NextResponse.json({ error: "Identifiant de fabrication invalide." }, { status: 400 });
  }

  const session = await getSupabaseServerClient();
  const { data: auth, error: authError } = session
    ? await session.auth.getUser() : { data: { user: null }, error: null };
  if (authError || !auth.user) {
    return NextResponse.json({ error: "Connexion administrateur requise." }, { status: 401 });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });

  const { data: job, error: jobError } = await admin.from("project_factory_jobs")
    .select("id,project_id,status").eq("id", jobId).eq("project_id", projectId).maybeSingle();
  if (jobError || !job) {
    return NextResponse.json({ error: "Travail de fabrication introuvable." }, { status: 404 });
  }
  if (job.status !== "awaiting_approval") {
    return NextResponse.json({ error: "Ce travail n'attend pas une revue finale.", status: job.status }, { status: 409 });
  }

  const { data, error } = await admin.rpc("gdj_admin_approve_factory_delivery", {
    p_job_id: jobId,
    p_admin_user_id: auth.user.id,
  });
  if (error || !data) {
    return NextResponse.json({
      error: error?.message?.slice(0, 300) ?? "La revue finale n'a pas pu être enregistrée.",
    }, { status: 409 });
  }

  return NextResponse.json({ approved: true, delivery: data }, {
    headers: { "Cache-Control": "no-store" },
  });
}


export async function GET(
  request: NextRequest,
  context: { params: Promise<{ projectId: string }> },
) {
  await requireMerkoraAdmin();
  const { projectId } = await context.params;
  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!/^[A-Za-z0-9_-]{3,160}$/.test(projectId) || !isUuid(jobId)) {
    return NextResponse.json({ error: "Références de revue invalides." }, { status: 400 });
  }
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });
  const { data: job, error } = await admin.from("project_factory_jobs")
    .select("id,project_id,status,manifest").eq("id", jobId)
    .eq("project_id", projectId).maybeSingle();
  if (error || !job || !job.manifest || typeof job.manifest !== "object" || Array.isArray(job.manifest)) {
    return NextResponse.json({ error: "Travail de fabrication introuvable." }, { status: 404 });
  }
  const manifest = job.manifest as Record<string, unknown>;
  const prefix = `${projectId}/${jobId}/`;
  const sourcePath = manifest.sourcePath;
  const sourceManifestPath = manifest.sourceManifestPath;
  const reportPath = manifest.reportPath;
  if (job.status !== "awaiting_approval" || manifest.buildResult !== "passed" ||
      typeof sourcePath !== "string" || !sourcePath.startsWith(prefix) ||
      !/^source-[a-f0-9]{64}\.tar\.gz$/.test(sourcePath.slice(prefix.length)) ||
      typeof sourceManifestPath !== "string" || !sourceManifestPath.startsWith(prefix) ||
      !/^source-[a-f0-9]{64}\.json$/.test(sourceManifestPath.slice(prefix.length)) ||
      typeof reportPath !== "string" || !reportPath.startsWith(prefix) ||
      !/^build-report-[a-f0-9]{64}\.json$/.test(reportPath.slice(prefix.length))) {
    return NextResponse.json({ error: "Les preuves ne sont pas prêtes pour une revue." }, { status: 409 });
  }
  const [archive, sourceManifest, report] = await Promise.all([
    admin.storage.from("merkora-factory-artifacts").createSignedUrl(sourcePath, 600),
    admin.storage.from("merkora-factory-artifacts").createSignedUrl(sourceManifestPath, 600),
    admin.storage.from("merkora-factory-artifacts").createSignedUrl(reportPath, 600),
  ]);
  if (archive.error || sourceManifest.error || report.error ||
      !archive.data?.signedUrl || !sourceManifest.data?.signedUrl || !report.data?.signedUrl) {
    return NextResponse.json({ error: "Liens de revue sécurisés indisponibles." }, { status: 503 });
  }
  return NextResponse.json({
    expiresInSeconds: 600,
    artifacts: {
      applicationArchive: archive.data.signedUrl,
      sourceManifest: sourceManifest.data.signedUrl,
      verificationReport: report.data.signedUrl,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
