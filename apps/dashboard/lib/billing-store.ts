import "server-only";

import { PaymentQuoteSchema, type PaymentQuote } from "@readback/contracts";
import { getOptionalServerSupabase } from "@/lib/supabase/server";

export type CopayDisplayStatus =
  | "sent"
  | "paid"
  | "updated"
  | "unavailable"
  | "void"
  | "uncollectible";

export interface CopayStatusView {
  paymentQuoteId: string;
  patientId: string;
  appointmentId: string;
  status: CopayDisplayStatus;
  statusLabel: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  paymentUrl?: string;
  provider?: string;
  providerInvoiceId?: string;
  providerCustomerId?: string;
  createdAt?: string;
  updatedAt?: string;
  paidAt?: string;
}

export interface CopayQuoteRow {
  idempotency_key: string;
  payment_quote_id: string | null;
  patient_id: string;
  appointment_id: string;
  status: string | null;
  payment_status: string | null;
  amount_due_cents: number | null;
  amount_paid_cents: number | null;
  currency: string | null;
  payment_url: string | null;
  provider: string | null;
  provider_payment_id: string | null;
  provider_customer_id: string | null;
  quote: unknown;
  created_at: string | null;
  updated_at: string | null;
  paid_at: string | null;
}

export async function getLatestCopayStatusForPatient(
  patientId: string,
): Promise<CopayStatusView | null> {
  const sb = getOptionalServerSupabase();
  if (!sb) {
    return null;
  }

  const { data, error } = await sb
    .from("followup_payment_quotes")
    .select(
      [
        "idempotency_key",
        "payment_quote_id",
        "patient_id",
        "appointment_id",
        "status",
        "payment_status",
        "amount_due_cents",
        "amount_paid_cents",
        "currency",
        "payment_url",
        "provider",
        "provider_payment_id",
        "provider_customer_id",
        "quote",
        "created_at",
        "updated_at",
        "paid_at",
      ].join(", "),
    )
    .eq("patient_id", patientId)
    .order("updated_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase getLatestCopayStatusForPatient failed: ${error.message}`);
  }

  return data ? mapCopayStatusRow(data as unknown as CopayQuoteRow) : null;
}

export function mapCopayStatusRow(row: CopayQuoteRow): CopayStatusView {
  const quote = parseQuote(row.quote);
  const paymentStatus = row.payment_status ?? quote?.payment_status;
  const quoteStatus = row.status ?? quote?.status;
  const status = displayStatus(quoteStatus, paymentStatus, row.payment_url ?? quote?.payment_url);

  return {
    paymentQuoteId: row.payment_quote_id ?? quote?.payment_quote_id ?? row.idempotency_key,
    patientId: row.patient_id,
    appointmentId: row.appointment_id,
    status,
    statusLabel: labelForStatus(status),
    amountDueCents: row.amount_due_cents ?? quote?.copay_cents ?? 0,
    amountPaidCents: row.amount_paid_cents ?? quote?.amount_paid_cents ?? 0,
    currency: row.currency ?? quote?.currency ?? "USD",
    paymentUrl: row.payment_url ?? quote?.payment_url,
    provider: row.provider ?? quote?.provider,
    providerInvoiceId: row.provider_payment_id ?? quote?.provider_payment_id,
    providerCustomerId: row.provider_customer_id ?? quote?.provider_customer_id,
    createdAt: row.created_at ?? quote?.created_at,
    updatedAt: row.updated_at ?? quote?.created_at,
    paidAt: row.paid_at ?? quote?.paid_at,
  };
}

function parseQuote(value: unknown): PaymentQuote | undefined {
  const parsed = PaymentQuoteSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function displayStatus(
  quoteStatus: string | undefined,
  paymentStatus: string | undefined,
  paymentUrl: string | undefined,
): CopayDisplayStatus {
  if (paymentStatus === "paid" || quoteStatus === "paid") {
    return "paid";
  }
  if (paymentStatus === "void" || quoteStatus === "void") {
    return "void";
  }
  if (paymentStatus === "uncollectible" || quoteStatus === "uncollectible") {
    return "uncollectible";
  }
  if (paymentStatus === "unavailable" || quoteStatus === "unavailable") {
    return "unavailable";
  }
  if (quoteStatus === "link_created" && paymentUrl) {
    return "sent";
  }
  return "updated";
}

function labelForStatus(status: CopayDisplayStatus): string {
  switch (status) {
    case "sent":
      return "Invoice sent";
    case "paid":
      return "Paid";
    case "unavailable":
      return "Unavailable";
    case "void":
      return "Voided";
    case "uncollectible":
      return "Uncollectible";
    case "updated":
      return "Updated";
  }
}
