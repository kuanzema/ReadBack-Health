import type {
  CreateCopayInvoiceInput,
  CreateCopayInvoiceResult,
  PaymentProvider,
} from "./types";

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const;

  async createCopayInvoice(
    input: CreateCopayInvoiceInput,
  ): Promise<CreateCopayInvoiceResult> {
    return {
      provider: this.name,
      provider_payment_id: `mock_invoice_${input.appointment.appointment_id}`,
      provider_customer_id: `mock_customer_${input.patient_id}`,
      payment_url: `https://pay.test/readback/copay/${encodeURIComponent(
        input.payment_quote_id,
      )}`,
    };
  }
}
