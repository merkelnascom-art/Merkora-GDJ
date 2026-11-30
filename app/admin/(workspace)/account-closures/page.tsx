import Link from "next/link";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { AccountClosureQueue, type ClosureRequest } from "./queue";

export const dynamic = "force-dynamic";

export default async function AdminAccountClosuresPage() {
  await requireMerkoraAdmin();
  const supabase = await getSupabaseServerClient();
  const { data, error } = supabase
    ? await supabase.from("merkora_account_closure_requests")
        .select("id,user_id,user_email,reason,status,requested_at,resolved_at,admin_note")
        .order("requested_at", { ascending: false }).limit(100)
    : { data: null, error: new Error("Connexion à la base indisponible.") };

  return <main style={{ minHeight: "100vh", padding: "clamp(18px,4vw,40px)", background: "#f5f7fb", color: "#15223a" }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
      <div><p style={{ margin: 0, color: "#64748b", fontSize: 12, letterSpacing: ".12em" }}>MERKORA GDJ · ADMINISTRATION</p><h1 style={{ margin: "8px 0" }}>Demandes de fermeture de compte</h1><p style={{ margin: 0, color: "#64748b" }}>Examen humain des demandes. Aucune suppression automatique de compte ou d'historique financier.</p></div>
      <Link href="/admin" style={{ color: "#334155" }}>← Retour au tableau de bord</Link>
    </header>
    {error ? <p role="alert">Impossible de charger les demandes pour le moment.</p> : <AccountClosureQueue initialRequests={(data ?? []) as ClosureRequest[]} />}
  </main>;
}
