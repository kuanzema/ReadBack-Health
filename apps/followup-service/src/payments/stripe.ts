import type {
  CreateCopayInvoiceInput,
  CreateCopayInvoiceResult,
  PaymentProvider,
} from "./types";

type StripeCustomer = {
  id: string;
};

type StripeInvoice = {
  id: string;
  amount_due?: number | null;
  hosted_invoice_url?: string | null;
};

type StripeErrorResponse = {
  error?: {
    message?: string;
    type?: string;
  };
};

export type StripeInvoicePaymentProviderConfig = {
  secretKey: string;
  apiBaseUrl?: string;
  invoiceDaysUntilDue?: number;
  requireTestMode?: boolean;
  fetch?: typeof fetch;
};

export class StripeInvoicePaymentProvider implements PaymentProvider {
  readonly name = "stripe" as const;

  private readonly secretKey: string;
  private readonly apiBaseUrl: string;
  private readonly invoiceDaysUntilDue: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: StripeInvoicePaymentProviderConfig) {
    if (
      config.requireTestMode !== false &&
      !config.secretKey.startsWith("sk_test_")
    ) {
      throw new Error(
        "Stripe test mode requires STRIPE_SECRET_KEY to start with sk_test_",
      );
    }

    this.secretKey = config.secretKey;
    this.apiBaseUrl = config.apiBaseUrl ?? "https://api.stripe.com/v1";
    this.invoiceDaysUntilDue = config.invoiceDaysUntilDue ?? 30;
    this.fetchImpl = config.fetch ?? fetch;
  }

  async createCopayInvoice(
    input: CreateCopayInvoiceInput,
  ): Promise<CreateCopayInvoiceResult> {
    const customer = await this.requestJson<StripeCustomer>(
      "/customers",
      {
        name: input.patient_display_name,
        email: input.recipient.email,
        phone: input.recipient.phone_e164,
        description: `Readback Health demo patient ${input.patient_id}`,
        "metadata[call_id]": input.call_id,
        "metadata[patient_id]": input.patient_id,
        "metadata[patient_display_name]": input.patient_display_name,
      },
      `${input.idempotency_key}:customer`,
    );

    const invoiceMetadata = invoiceMetadataFromInput(input);
    await this.requestJson(
      "/invoiceitems",
      {
        customer: customer.id,
        amount: input.appointment.copay_cents,
        currency: input.appointment.currency.toLowerCase(),
        description: input.description,
        ...invoiceMetadata,
      },
      `${input.idempotency_key}:invoiceitem`,
    );

    const invoice = await this.requestJson<StripeInvoice>(
      "/invoices",
      {
        customer: customer.id,
        collection_method: "send_invoice",
        days_until_due: this.invoiceDaysUntilDue,
        pending_invoice_items_behavior: "include",
        auto_advance: "false",
        description: input.description,
        ...invoiceMetadata,
      },
      `${input.idempotency_key}:invoice`,
    );

    const finalizedInvoice = await this.requestJson<StripeInvoice>(
      `/invoices/${invoice.id}/finalize`,
      {
        auto_advance: "false",
      },
      `${input.idempotency_key}:finalize`,
    );

    const paymentUrl =
      finalizedInvoice.hosted_invoice_url ?? invoice.hosted_invoice_url;
    if (!paymentUrl) {
      throw new Error(
        "Stripe finalized the invoice without a hosted invoice URL",
      );
    }
    if (finalizedInvoice.amount_due !== input.appointment.copay_cents) {
      throw new Error(
        `Stripe invoice amount mismatch: expected ${input.appointment.copay_cents}, got ${finalizedInvoice.amount_due ?? "unknown"}`,
      );
    }

    return {
      provider: this.name,
      provider_payment_id: finalizedInvoice.id,
      provider_customer_id: customer.id,
      payment_url: paymentUrl,
    };
  }

  private async requestJson<T>(
    path: string,
    params: Record<string, string | number | undefined>,
    idempotencyKey: string,
  ): Promise<T> {
    const response = await this.fetchImpl(this.url(path), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": idempotencyKey,
      },
      body: toFormBody(params),
    });
    const json = await parseJson(response);

    if (!response.ok) {
      throw new Error(`Stripe ${path} failed: ${formatStripeError(json)}`);
    }

    return json as T;
  }

  private url(path: string): string {
    const base = this.apiBaseUrl.endsWith("/")
      ? this.apiBaseUrl
      : `${this.apiBaseUrl}/`;
    return new URL(path.replace(/^\//, ""), base).toString();
  }
}

function invoiceMetadataFromInput(
  input: CreateCopayInvoiceInput,
): Record<string, string | number | undefined> {
  return {
    "metadata[payment_quote_id]": input.payment_quote_id,
    "metadata[call_id]": input.call_id,
    "metadata[patient_id]": input.patient_id,
    "metadata[patient_display_name]": input.patient_display_name,
    "metadata[patient_phone_e164]": input.recipient.phone_e164,
    "metadata[patient_email]": input.recipient.email,
    "metadata[appointment_id]": input.appointment.appointment_id,
    "metadata[appointment_provider_name]": input.appointment.provider_name,
    "metadata[appointment_location_name]": input.appointment.location_name,
    "metadata[appointment_start_at]": input.appointment.start_at,
    "metadata[appointment_start_display]": input.appointment.start_display,
    "metadata[clinic_name]": input.clinic?.name,
  };
}

function toFormBody(
  params: Record<string, string | number | undefined>,
): URLSearchParams {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      body.set(key, String(value));
    }
  }
  return body;
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

function formatStripeError(json: unknown): string {
  const error = (json as StripeErrorResponse).error;
  return error?.message ?? error?.type ?? "Unknown Stripe error";
}
