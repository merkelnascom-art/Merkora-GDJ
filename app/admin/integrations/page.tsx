import "../(workspace)/workspace.css";
import { AdminWorkspaceNav } from "@/components/admin/admin-workspace-nav";
import AdminIntegrationsOperationalPanel from "@/components/admin/admin-integrations-operational-panel";
import { requireMerkoraAdmin } from "@/lib/supabase/admin-guard";

export const dynamic = "force-dynamic";

export default async function AdminIntegrationsPage() {
  await requireMerkoraAdmin();
  return (
    <>
      <AdminWorkspaceNav active="/admin/integrations" />
      <AdminIntegrationsOperationalPanel />
    </>
  );
}
