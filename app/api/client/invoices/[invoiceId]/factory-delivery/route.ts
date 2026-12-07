import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const BUCKET = "merkora-factory-artifacts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validArtifactPaths(projectId: string, jobId: string, manifest: Record<string, unknown>) {
  const prefix = `${projectId}/${jobId}/`;
  const sourcePath = manifest.sourcePath;
  const sourceManifestPath = manifest.sourceManifestPath;
  const reportPath = manifest.reportPath;
  return typeof sourcePath === "string" && sourcePath.startsWith(prefix) &&
    /^source-[a-f0-9]{64}\.tar\.gz$/.test(sourcePath.slice(prefix.length)) &&
    typeof sourceManifestPath === "string" && sourceManifestPath.startsWith(prefix) &&
    /^source-[a-f0-9]{64}\.json$/.test(sourceManifestPath.slice(prefix.length)) &&
    typeof reportPath === "string" && reportPath.startsWith(prefix) &&
    /^build-report-[a-f0-9]{64}\.json$/.test(reportPath.slice(prefix.length))
    ? { sourcePath, sourceManifestPath, reportPath } : null;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ invoiceId: string }> },
) {
  const { invoiceId } = await context.params;
  const session = await getSupabaseServerClient();
  if (!session) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const { data: auth, error: authError } = await session.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ error: "Service sécurisé indisponible." }, { status: 503 });

  const { data: invoice, error: invoiceError } = await admin.from("client_invoices")
    .select("id,client_user_id,quote_version_id,payment_status")
    .eq("id", invoiceId).eq("client_user_id", auth.user.id).maybeSingle();
  if (invoiceError || !invoice || invoice.payment_status !== "paid") {
    return NextResponse.json({ error: "Facture réglée introuvable." }, { status: 404 });
  }
  const { data: version } = await admin.from("client_quote_versions")
    .select("id,quote_id").eq("id", invoice.quote_version_id)
    .eq("client_user_id", auth.user.id).maybeSingle();
  if (!version) return NextResponse.json({ error: "Version de devis introuvable." }, { status: 404 });
  const { data: quote } = await admin.from("client_quotes")
    .select("id,request_id").eq("id", version.quote_id)
    .eq("client_user_id", auth.user.id).maybeSingle();
  if (!quote) return NextResponse.json({ error: "Devis introuvable." }, { status: 404 });
  const { data: request } = await admin.from("client_requests")
    .select("project_id").eq("id", quote.request_id)
    .eq("user_id", auth.user.id).maybeSingle();
  if (!request || typeof request.project_id !== "string") {
    return NextResponse.json({ error: "Projet non relié à cette facture." }, { status: 409 });
  }
  const { data: project } = await admin.from("user_projects")
    .select("id,user_id").eq("id", request.project_id)
    .eq("user_id", auth.user.id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });

  const { data: job, error: jobError } = await admin.from("project_factory_jobs")
    .select("id,status,manifest").eq("project_id", project.id)
    .eq("manifest->>invoiceId", invoice.id)
    .in("status", ["ready", "delivered"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (jobError || !job || !isRecord(job.manifest)) {
    return NextResponse.json({ error: "Les livrables ne sont pas encore approuvés pour remise." }, { status: 409 });
  }
  if (job.manifest.invoiceId !== invoice.id || job.manifest.clientUserId !== auth.user.id ||
      !job.manifest.deliveryApprovedAt || job.manifest.buildResult !== "passed" ||
      job.manifest.taskGraphComplete !== true || job.manifest.awaitingHumanApproval === true) {
    return NextResponse.json({ error: "La revue humaine finale n'est pas terminée." }, { status: 409 });
  }

  const paths = validArtifactPaths(project.id, job.id, job.manifest);
  if (!paths) return NextResponse.json({ error: "Les références des livrables sont invalides." }, { status: 409 });

  const [archive, sourceManifest, report] = await Promise.all([
    admin.storage.from(BUCKET).createSignedUrl(paths.sourcePath, 600),
    admin.storage.from(BUCKET).createSignedUrl(paths.sourceManifestPath, 600),
    admin.storage.from(BUCKET).createSignedUrl(paths.reportPath, 600),
  ]);
  if (archive.error || sourceManifest.error || report.error ||
      !archive.data?.signedUrl || !sourceManifest.data?.signedUrl || !report.data?.signedUrl) {
    return NextResponse.json({ error: "Création des liens sécurisés de livraison impossible." }, { status: 503 });
  }

  if (job.status === "ready") {
    const { error: deliveryError } = await admin.rpc("gdj_mark_factory_delivery_delivered", {
      p_job_id: job.id,
      p_client_user_id: auth.user.id,
    });
    if (deliveryError) {
      return NextResponse.json({ error: "La remise sécurisée n'a pas pu être enregistrée." }, { status: 409 });
    }
  }

  return NextResponse.json({
    jobId: job.id,
    status: "delivered",
    expiresInSeconds: 600,
    artifacts: {
      applicationArchive: archive.data.signedUrl,
      sourceManifest: sourceManifest.data.signedUrl,
      verificationReport: report.data.signedUrl,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
