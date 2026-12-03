import { NextResponse, type NextRequest } from "next/server";
import { isMerkoraAdminEmail } from "@/lib/supabase/admin-constants";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { verifyMerkoraGitHubReadWrite } from "@/lib/server/merkora-github-app";

export const dynamic = "force-dynamic";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try { return Boolean(origin && host && new URL(origin).host === host); }
  catch { return false; }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Service d'administration indisponible." }, { status: 503 });
  }
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }
  if (!isMerkoraAdminEmail(user.email)) {
    return NextResponse.json({ error: "Accès administrateur refusé." }, { status: 403 });
  }

  const result = await verifyMerkoraGitHubReadWrite();
  if (!result.ok) {
    const messages: Record<typeof result.reason, string> = {
      not_configured: "Les identifiants de l'application GitHub MerKora sont incomplets dans cette Preview.",
      invalid_configuration: "La configuration de l'application GitHub MerKora est invalide.",
      app_auth_rejected: "GitHub a refusé l'authentification de l'application. Vérifie son App ID, sa clé privée et son installation.",
      repository_access_denied: "L'application est authentifiée, mais n'accède pas au dépôt MerKora-GDJ.",
      read_access_denied: "L'application n'a pas pu lire la branche centralisée.",
      workflow_access_denied: "L'application ne possède pas l'accès Actions requis ou le workflow MerKora n'est pas actif.",
      write_access_denied: "La lecture fonctionne peut-être, mais GitHub n'a pas accordé contents:write à l'application.",
      readback_failed: "Le fichier de contrôle a été écrit, mais sa relecture n'a pas pu être confirmée.",
      cleanup_pending: "Le test a créé une branche temporaire qui n'a pas pu être supprimée automatiquement.",
      network_error: "La vérification GitHub a rencontré une erreur réseau.",
    };
    return NextResponse.json({
      verified: false,
      reason: result.reason,
      ...(result.httpStatus ? { httpStatus: result.httpStatus } : {}),
      ...(result.cleanupBranch ? { cleanupBranch: result.cleanupBranch } : {}),
      message: messages[result.reason],
      sideEffects: result.cleanupBranch ? "temporary_branch_requires_cleanup" : "none",
    }, { status: result.reason === "not_configured" ? 503 : 502, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({
    verified: true,
    read: true,
    write: true,
    workflow: true,
    cleanup: "complete",
    repository: result.repository,
    testedBranch: result.testedBranch,
    message: "GitHub App authentifiée. Lecture, écriture et accès au workflow vérifiés ; la branche temporaire a ensuite été supprimée.",
    sideEffects: "temporary_branch_created_and_deleted",
  }, { headers: { "Cache-Control": "no-store" } });
}
