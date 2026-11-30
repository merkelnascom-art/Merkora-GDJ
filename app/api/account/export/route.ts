import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const omittedTables: string[] = [];
  async function rows<T>(name: string, query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
    const { data, error } = await query;
    if (error) { omittedTables.push(name); return []; }
    return data ?? [];
  }

  const profile = await rows("user_profiles", supabase.from("user_profiles").select("*").eq("user_id", user.id));
  const projects = await rows("user_projects", supabase.from("user_projects").select("*").eq("user_id", user.id));
  const dossiers = await rows("user_project_dossiers", supabase.from("user_project_dossiers").select("*").eq("user_id", user.id));
  const requests = await rows("client_requests", supabase.from("client_requests").select("*").eq("user_id", user.id));
  const quotes = await rows("client_quotes", supabase.from("client_quotes").select("*").eq("client_user_id", user.id));
  const quoteVersions = await rows("client_quote_versions", supabase.from("client_quote_versions").select("*").eq("client_user_id", user.id));
  const quoteDecisions = await rows("client_quote_decisions", supabase.from("client_quote_decisions").select("*").eq("client_user_id", user.id));
  const invoices = await rows("client_invoices", supabase.from("client_invoices").select("*").eq("client_user_id", user.id));
  const invoiceIds = invoices.map((invoice) => invoice.id);
  const projectLaunches = await rows("client_project_launches", supabase.from("client_project_launches").select("*").eq("client_user_id", user.id));
  const invoicePayments = await rows("gdj_invoice_payments", supabase.from("gdj_invoice_payments").select("*").eq("client_user_id", user.id));
  const invoicePaymentIds = invoicePayments.map((payment) => payment.id);
  const invoicePaymentLines = invoicePaymentIds.length
    ? await rows("gdj_invoice_payment_lines", supabase.from("gdj_invoice_payment_lines").select("*").in("invoice_payment_id", invoicePaymentIds))
    : [];
  const paymentDeclarations = await rows("client_payment_declarations", supabase.from("client_payment_declarations").select("*").eq("client_user_id", user.id));
  const paymentReviews = await rows("client_payment_reviews", supabase.from("client_payment_reviews").select("*").eq("client_user_id", user.id));
  const subscriptions = await rows("client_subscriptions", supabase.from("client_subscriptions").select("*").eq("user_id", user.id));
  const subscriptionEvents = await rows("client_subscription_events", supabase.from("client_subscription_events").select("*").eq("user_id", user.id));
  const walletAccounts = await rows("gdj_wallet_accounts", supabase.from("gdj_wallet_accounts").select("*").eq("user_id", user.id));
  const walletIds = walletAccounts.map((account: { id: string }) => account.id);
  const walletCredits = walletIds.length ? await rows("gdj_wallet_credits", supabase.from("gdj_wallet_credits").select("*").in("wallet_account_id", walletIds)) : [];
  const walletLedger = walletIds.length ? await rows("gdj_wallet_ledger", supabase.from("gdj_wallet_ledger").select("*").in("wallet_account_id", walletIds)) : [];
  const topups = await rows("gdj_wallet_topup_requests", supabase.from("gdj_wallet_topup_requests").select("*").eq("requested_by", user.id));
  const transfers = walletIds.length
    ? await rows("gdj_wallet_transfers", supabase.from("gdj_wallet_transfers").select("*")
        .or(`sender_account_id.in.(${walletIds.join(",")}),recipient_account_id.in.(${walletIds.join(",")})`))
    : [];
  const referralCodes = await rows("gdj_referral_codes", supabase.from("gdj_referral_codes").select("*").eq("user_id", user.id));
  const referralRelationships = await rows("gdj_referral_relationships", supabase.from("gdj_referral_relationships").select("*").or(`referrer_user_id.eq.${user.id},referred_user_id.eq.${user.id}`));
  const referralRewards = await rows("gdj_referral_rewards", supabase.from("gdj_referral_rewards").select("*").eq("recipient_user_id", user.id));
  const idpRequests = await rows("idp_requests", supabase.from("idp_requests").select("*").eq("client_user_id", user.id));
  const idpRequestIds = idpRequests.map((request) => request.id);
  const idpRequestEvents = idpRequestIds.length
    ? await rows("idp_request_events", supabase.from("idp_request_events").select("*").in("request_id", idpRequestIds))
    : [];
  const organizationsOwned = await rows("organizations_owned", supabase.from("organizations").select("*").eq("owner_user_id", user.id));
  const organizationMemberships = await rows("organization_memberships", supabase.from("organization_memberships").select("*").eq("user_id", user.id));
  const organizationIds = Array.from(new Set([
    ...organizationsOwned.map((organization) => organization.id),
    ...organizationMemberships.map((membership) => membership.organization_id),
  ]));
  const organizations = organizationIds.length
    ? await rows("organizations", supabase.from("organizations").select("*").in("id", organizationIds))
    : organizationsOwned;
  const organizationDepartments = organizationIds.length
    ? await rows("organization_departments", supabase.from("organization_departments").select("*").in("organization_id", organizationIds))
    : [];
  const organizationWorkspaces = organizationIds.length
    ? await rows("organization_workspaces", supabase.from("organization_workspaces").select("*").in("organization_id", organizationIds))
    : [];
  const organizationProjectLinks = organizationIds.length
    ? await rows("organization_project_links", supabase.from("organization_project_links").select("*").in("organization_id", organizationIds))
    : [];
  const organizationAuditEvents = organizationIds.length
    ? await rows("organization_audit_events", supabase.from("organization_audit_events").select("*").in("organization_id", organizationIds))
    : [];
  const organizationSubscriptionEvents = organizationIds.length
    ? await rows("organization_subscription_events", supabase.from("organization_subscription_events").select("*").in("organization_id", organizationIds))
    : [];
  const securityEvents = await rows("merkora_security_events", supabase.from("merkora_security_events").select("*").eq("user_id", user.id));
  const notificationPreferences = await rows("merkora_notification_preferences", supabase.from("merkora_notification_preferences").select("*").eq("user_id", user.id));
  const walletLimits = await rows("merkora_wallet_limits", supabase.from("merkora_wallet_limits").select("*").eq("user_id", user.id));
  const closureRequests = await rows("merkora_account_closure_requests", supabase.from("merkora_account_closure_requests").select("*").eq("user_id", user.id));

  const payload = {
    product: "MerKora GDJ",
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email ?? null, createdAt: user.created_at ?? null, lastSignInAt: user.last_sign_in_at ?? null },
    data: {
      profile, projects, dossiers, requests, quotes, quoteVersions, quoteDecisions, invoices,
      paymentDeclarations, paymentReviews, subscriptions, subscriptionEvents, walletAccounts,
      walletCredits, walletLedger, topups, transfers, referralCodes, referralRelationships,
      referralRewards, idpRequests, idpRequestEvents, projectLaunches, invoicePayments,
      invoicePaymentLines, organizations, organizationMemberships, organizationDepartments,
      organizationWorkspaces, organizationProjectLinks, organizationAuditEvents,
      organizationSubscriptionEvents, securityEvents, notificationPreferences, walletLimits,
      closureRequests,
    },
    omittedTables,
    note: "Les données sont limitées à celles accessibles à ce compte selon les politiques de sécurité. Les mots de passe, secrets d'authentification et codes PIN ne sont jamais exportés.",
  };
  const filename = `merkora-donnees-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
