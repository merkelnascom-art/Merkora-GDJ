import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Service de compte indisponible." }, { status: 503 });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });

  const omittedTables: string[] = [];
  async function rows(name: string, query: any) {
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
      referralRewards, idpRequests, notificationPreferences, walletLimits, closureRequests,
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
