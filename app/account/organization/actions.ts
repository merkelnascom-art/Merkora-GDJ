"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/supabase/auth-context";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const permissionsByRole: Record<string, string[]> = {
  admin: ["manage_members", "manage_roles", "manage_projects", "manage_workspaces", "view_audit", "manage_settings"],
  department_manager: ["view_department", "manage_department_members", "manage_department_projects", "view_department_reports"],
  project_manager: ["view_project", "manage_project_tasks", "manage_project_documents", "submit_project_delivery"],
  collaborator: ["view_assigned_work", "update_assigned_work", "upload_project_documents"],
  auditor: ["view_audit", "view_project", "view_financial_reports"],
  external_partner: ["view_shared_project", "upload_shared_deliverables"],
};

async function requireOrganizationAdmin(organizationId: string) {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth");
  const supabase = await getSupabaseServerClient();
  if (!supabase) redirect("/account/organization?error=cloud_unavailable");
  const { data: membership } = await supabase.from("organization_memberships")
    .select("id,role,status")
    .eq("organization_id", organizationId)
    .eq("user_id", context.userId)
    .maybeSingle();
  if (!membership || membership.status !== "active" || !["owner", "admin"].includes(membership.role)) {
    redirect("/account/organization?error=permission_denied");
  }
  return { context, supabase };
}

export async function createOrganizationDepartment(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!organizationId || name.length < 2 || name.length > 120) redirect("/account/organization?error=invalid_department");
  const { context, supabase } = await requireOrganizationAdmin(organizationId);
  const { error } = await supabase.from("organization_departments").insert({
    organization_id: organizationId,
    name,
    description: description || null,
    created_by: context.userId,
  });
  if (error) redirect("/account/organization?error=department_create_failed");
  revalidatePath("/account/organization");
  redirect("/account/organization?saved=department");
}

export async function createOrganizationWorkspace(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "").trim();
  const departmentId = String(formData.get("department_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const visibility = String(formData.get("visibility") ?? "restricted");
  if (!organizationId || name.length < 2 || name.length > 120 || !["restricted", "organization"].includes(visibility)) {
    redirect("/account/organization?error=invalid_workspace");
  }
  const { context, supabase } = await requireOrganizationAdmin(organizationId);
  const { error } = await supabase.from("organization_workspaces").insert({
    organization_id: organizationId,
    department_id: departmentId || null,
    name,
    description: description || null,
    visibility,
    created_by: context.userId,
  });
  if (error) redirect("/account/organization?error=workspace_create_failed");
  revalidatePath("/account/organization");
  redirect("/account/organization?saved=workspace");
}

export async function updateOrganizationMember(formData: FormData) {
  const organizationId = String(formData.get("organization_id") ?? "").trim();
  const membershipId = String(formData.get("membership_id") ?? "").trim();
  const role = String(formData.get("role") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  if (!organizationId || !membershipId || !permissionsByRole[role] || !["active", "suspended", "revoked"].includes(status)) {
    redirect("/account/organization?error=invalid_member_change");
  }
  const { supabase } = await requireOrganizationAdmin(organizationId);
  const { error } = await supabase.from("organization_memberships")
    .update({ role, status, permissions: permissionsByRole[role] })
    .eq("id", membershipId)
    .eq("organization_id", organizationId)
    .neq("role", "owner");
  if (error) redirect("/account/organization?error=member_update_failed");
  revalidatePath("/account/organization");
  redirect("/account/organization?saved=member");
}
