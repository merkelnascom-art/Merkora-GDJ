import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const checkoutSql = readFileSync(
  resolve(process.cwd(), "docs/implementation/gdj-invoice-checkout.sql.draft"),
  "utf8",
);

function functionBody(name: string): string {
  const start = checkoutSql.indexOf(`create or replace function public.${name}(`);
  expect(start, `SQL function ${name} must exist`).toBeGreaterThanOrEqual(0);
  const nextFunction = checkoutSql.indexOf("\ncreate or replace function public.", start + 1);
  return checkoutSql.slice(start, nextFunction < 0 ? checkoutSql.length : nextFunction);
}

describe("GDJ invoice checkout SQL contract", () => {
  it("keeps every PL/pgSQL function body correctly dollar-quoted", () => {
    const delimiters = checkoutSql.match(/\$\$/g) ?? [];
    expect(delimiters.length % 2).toBe(0);
    expect(checkoutSql).not.toMatch(/as \$(?:\r?\n)\s*declare/);
    expect(checkoutSql).not.toMatch(/\r?\n\$;\s*\n\s*revoke all on function/);
  });

  it("preserves an existing accepted decision when invoice creation is retried", () => {
    const acceptance = functionBody("pctd_accept_quote_and_create_invoice");
    expect(acceptance).toContain("v_decision_exists := found;");
    expect(acceptance).toContain("if not v_decision_exists then");
    expect(acceptance).toContain("where quote_version_id = v_version.id and client_user_id = v_user_id");
  });

  it("creates an invoice only from the exact published and accepted quote snapshot", () => {
    const acceptance = functionBody("pctd_accept_quote_and_create_invoice");
    expect(acceptance).toContain("v_version.published_at is null");
    expect(acceptance).toContain("v_quote ->> 'customerCanAccept'");
    expect(acceptance).toContain("from public.client_quotes q");
    expect(acceptance).toContain("for update");
    expect(acceptance).toContain("v_total_gdj <> v_total_xof * 4");
    expect(acceptance).toContain("insert into public.client_invoices");
    const adminInvoice = functionBody("pctd_create_invoice_from_accepted_quote");
    expect(adminInvoice).toContain("Le PCTD n’a pas autorisé la facturation");
  });

  it("makes quote versions and client decisions append-only", () => {
    expect(checkoutSql).toContain("create trigger client_quote_versions_append_only");
    expect(checkoutSql).toContain("create trigger client_quote_decisions_append_only");
    expect(checkoutSql).toContain("before update or delete on public.client_quote_versions");
    expect(checkoutSql).toContain("before update or delete on public.client_quote_decisions");
  });

  it("keeps an accepted quote payable after display expiry or a later version", () => {
    const payment = functionBody("gdj_pay_client_invoice");
    expect(payment).toContain("An accepted snapshot remains payable");
    expect(payment).toContain("v_quote_total_xof is distinct from v_total_xof");
    expect(payment).toContain("v_quote_total_gdj is distinct from v_total_gdj");
    expect(payment).not.toContain("v.valid_until >= current_date");
  });

  it("creates the commercial launch prerequisite atomically with invoice payment", () => {
    const payment = functionBody("gdj_pay_client_invoice");
    const spend = payment.indexOf("public.gdj_wallet_spend(");
    const outbox = payment.indexOf("insert into public.gdj_factory_handoff_outbox");
    const launch = payment.indexOf("insert into public.client_project_launches");
    expect(spend).toBeGreaterThanOrEqual(0);
    expect(outbox).toBeGreaterThan(spend);
    expect(launch).toBeGreaterThan(outbox);
    expect(payment).toContain("v_existing_launch.invoice_id <> v_invoice.id");
    expect(payment).toContain("'project_launch_recorded', true");
  });

  it("debits GDJ and writes the invoice receipt and factory outbox in one transaction", () => {
    const payment = functionBody("gdj_pay_client_invoice");
    const spend = payment.indexOf("public.gdj_wallet_spend(");
    const receipt = payment.indexOf("insert into public.gdj_invoice_payments");
    const invoiceUpdate = payment.indexOf("update public.client_invoices");
    const outbox = payment.indexOf("insert into public.gdj_factory_handoff_outbox");
    expect(spend).toBeGreaterThanOrEqual(0);
    expect(receipt).toBeGreaterThan(spend);
    expect(invoiceUpdate).toBeGreaterThan(receipt);
    expect(outbox).toBeGreaterThan(invoiceUpdate);
    expect(payment).toContain("for update");
    expect(payment).toContain("'status', 'insufficient_balance'");
  });

  it("saves quote drafts atomically and publishes a new immutable version", () => {
    const save = functionBody("pctd_save_quote_draft");
    const publish = functionBody("pctd_publish_quote_draft");
    expect(save).toContain("for update");
    expect(save).toContain("v_total_gdj <> v_total_xof * 4");
    expect(save).toContain("insert into public.pctd_quote_evaluations");
    expect(publish).toContain("customerCanAccept");
    expect(publish).toContain("v_latest + 1");
    expect(publish).toContain("from public.client_quotes q");
    expect(publish).toContain("for update");
    expect(publish).toContain("insert into public.client_quote_versions");
  });
});
