import "../(workspace)/workspace.css";
import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import { FeexpayHistoryPanel } from "@/components/admin/feexpay-history-panel";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";

export const dynamic = "force-dynamic";

export default async function FeexpayHistoryPage() {
  await requireMerkoraAdmin();
  return <>
    <AdminWorkspaceNav active="/admin/feexpay-history" />
    <FeexpayHistoryPanel />
  </>;
}
