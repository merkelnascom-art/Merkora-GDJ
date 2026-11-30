import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { buildGdjInvoicePaymentLines } from "@/lib/merkora-core/gdj-invoice-payment-lines";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ invoiceId: string }> };
const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function POST(request: NextRequest, context: RouteContext) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { originHost = ""; }
  if (!originHost || !host || originHost !== host) {
    return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  }

  const { invoiceId } = await context.params;
  if (!uuid(invoiceId)) {
    return NextResponse.json({ error: "Identifiant de facture invalide." }, { status: 400 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Le service de paiement GDJ n'est pas configuré." }, { status: 503 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Données de paiement invalides." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !uuid((body as Record<string, unknown>).idempotencyKey)) {
    return NextResponse.json({ error: "Une clé de transaction unique est obligatoire." }, { status: 400 });
  }

  const walletPin = (body as Record<string, unknown>).walletPin;
  if (typeof walletPin !== "string" || !/^[0-9]{6}$/.test(walletPin)) {
    return NextResponse.json({ error: "Le code confidentiel du portefeuille doit contenir six chiffres." }, { status: 400 });
  }

  const { data: invoice, error: invoiceReadError } = await supabase.from("client_invoices")
    .select("id,total_amount,quote_version_id,payment_status")
    .eq("id", invoiceId)
    .eq("client_user_id", user.id)
    .maybeSingle();
  if (invoiceReadError || !invoice) {
    return NextResponse.json({ error: "Facture introuvable pour ce compte." }, { status: 404 });
  }
  if (invoice.payment_status !== "paid") {
    const { data: quoteVersion, error: quoteReadError } = await supabase.from("client_quote_versions")
      .select("snapshot")
      .eq("id", invoice.quote_version_id)
      .eq("client_user_id", user.id)
      .maybeSingle();
    if (quoteReadError || !quoteVersion?.snapshot || typeof quoteVersion.snapshot !== "object" || Array.isArray(quoteVersion.snapshot)) {
      return NextResponse.json({ error: "Le snapshot accepté du devis est introuvable." }, { status: 409 });
    }
    const snapshot = quoteVersion.snapshot as Record<string, unknown>;
    const quote = snapshot.quote && typeof snapshot.quote === "object" && !Array.isArray(snapshot.quote)
      ? snapshot.quote as Record<string, unknown> : snapshot;
    const rawLines = Array.isArray(quote.lines) ? quote.lines : [];
    try {
      buildGdjInvoicePaymentLines({
        invoiceTotalXof: Number(invoice.total_amount),
        merKoraTotalXof: Number(quote.totalXof),
        externalCostsXof: Number(quote.externalCostsXof ?? 0),
        customerTotalXof: Number(quote.customerTotalXof),
        customerTotalGdj: Number(quote.customerTotalGdj),
        lines: rawLines.map((value) => {
          const line = value && typeof value === "object" && !Array.isArray(value)
            ? value as Record<string, unknown> : {};
          return {
            itemId: String(line.itemId ?? ""),
            label: String(line.label ?? ""),
            amountXof: Number(line.amountXof),
            amountGdj: Number(line.amountGdj),
            status: line.status as "included" | "priced" | "requires_review",
            tariffRuleId: typeof line.tariffRuleId === "string" ? line.tariffRuleId : undefined,
          };
        }),
      });
    } catch (cause) {
      return NextResponse.json({
        error: cause instanceof Error ? cause.message : "Les lignes du devis ne sont pas payables.",
      }, { status: 409 });
    }
  
    }

  const { data, error } = await supabase.rpc("gdj_pay_client_invoice", {
    p_invoice_id: invoiceId,
    p_operation_id: (body as Record<string, unknown>).idempotencyKey,
    p_pin: walletPin,
  });

  if (error || !data || typeof data !== "object") {
    const code = error?.code ?? "";
    const schemaMissing = ["42883", "42P01", "PGRST202", "PGRST205"].includes(code);
    return NextResponse.json({
      error: schemaMissing
        ? "Le paiement GDJ des factures n'est pas encore activé sur cette base."
        : "Le paiement de cette facture n'a pas pu être confirmé. Aucun reçu acquitté n'a été émis.",
    }, { status: schemaMissing ? 503 : 409 });
  }

  const result = data as Record<string, unknown>;
  if (result.status === "pin_invalid") {
    return NextResponse.json({ error: "Code portefeuille incorrect ou temporairement verrouillé." }, { status: 403 });
  }
  if (result.status === "insufficient_balance") {
    return NextResponse.json({
      ...result,
      message: "Solde GDJ insuffisant. Recharge uniquement le complément indiqué, puis règle la facture en GDJ.",
    }, { status: 409 });
  }
  if (result.status === "already_paid") {
    if (typeof result.payment_id === "string") {
      const { data: handoff } = await supabase.functions.invoke("gdj-factory-handoff-dispatcher", {
        body: { paymentId: result.payment_id },
      });
      return NextResponse.json({
        ...result,
        factory_handoff_status: handoff && typeof handoff.status === "string"
          ? handoff.status : result.factory_handoff_status ?? "pending_dispatcher_activation",
        message: "Cette facture est déjà acquittée. Le dossier de transmission est vérifié à nouveau sans débiter le portefeuille une seconde fois.",
      }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ ...result, message: "Cette facture est déjà acquittée. Son reçu existant est conservé." });
  }
  if (result.status !== "paid") {
    return NextResponse.json({
      ...result,
      error: "La facture n'est pas encore payable. Vérifie son acceptation et son statut.",
    }, { status: 409 });
  }

  // The payment transaction has already committed. Handoff failures must never
  // turn a confirmed debit into a failed checkout response; the outbox is durable
  // and can be retried by an authorized dispatcher.
  const { data: handoff, error: handoffError } = await supabase.functions.invoke(
    "gdj-factory-handoff-dispatcher",
    { body: { paymentId: result.payment_id } },
  );

  const linesPaid = Number(result.lines_paid ?? 0);
  const lineMessage = linesPaid > 0
    ? `${linesPaid} prestation(s) ont été débitées individuellement et enregistrées dans le journal GDJ.`
    : "Les lignes de la facture sont enregistrées dans le journal GDJ.";
  return NextResponse.json({
    ...result,
    factory_handoff_status: !handoffError && handoff && typeof handoff.status === "string"
      ? handoff.status : "pending_dispatcher_activation",
    factory_handoff_error: handoffError ? "dispatcher_unavailable" : undefined,
    message: !handoffError && handoff && typeof handoff.status === "string"
      ? `Paiement GDJ confirmé. ${lineMessage} Le dossier de lancement a été traité selon son mode, ses autorisations et ses prérequis.`
      : `Paiement GDJ confirmé et facture acquittée. ${lineMessage} Le reçu est conservé ; la transmission à la Fabrique attend l'activation ou la reprise du dispatcher.`,
  }, { headers: { "Cache-Control": "no-store" } });
}
