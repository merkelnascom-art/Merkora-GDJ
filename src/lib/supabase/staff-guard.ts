import { redirect } from "next/navigation";
import { getAuthenticatedContext, type AuthenticatedContext } from "./auth-context";

const MERKORA_STAFF_ROLES = new Set(["designer", "developer", "admin", "superadmin"]);

export async function requireMerkoraStaff(): Promise<AuthenticatedContext> {
  const context = await getAuthenticatedContext();
  if (!context) redirect("/auth?next=%2Fstaff%2Fidp");
  if (!MERKORA_STAFF_ROLES.has(context.role)) redirect("/");
  return context;
}
