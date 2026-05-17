# Billing System Design

## Decision

This is a billing system. Copay invoice links are the first workflow, not the whole product.

The previous follow-up plan treated Stripe as P2 and warned not to put payments in the critical path. That guidance was correct for the appointment follow-up demo, but the product direction is now broader:

- Billing owns invoices, invoice lines, payment state, events, and auditability.
- Copay is the first invoice type.
- SMS/email is one delivery channel for invoices, not the billing source of truth.
- Stripe is the first payment processor, but the app contract must stay provider-neutral.

## Product Goal

Help clinic staff create, send, track, and reconcile patient payment requests.

Initial use case:

```text
Appointment confirmed
   |
   v
Create copay invoice
   |
   v
Send invoice link by SMS/email
   |
   v
Track open / paid / void / uncollectible state
   |
   v
Show billing status in dashboard
```

Later use cases:

- Resend invoice.
- Manually void invoice.
- Mark external payment.
- Track patient billing history.
- Show outstanding patient balance.
- Support adjustments, discounts, write-offs, and refunds.

## Scope

### Owns

- Patient billing accounts.
- Invoices.
- Invoice line items.
- Payment links.
- Payment status.
- Provider event ingestion.
- Billing events and audit log.
- Delivery requests for invoice links.
- Provider abstraction for Stripe and mock billing.

### Does Not Own

- Clinical eligibility or claims.
- Insurance adjudication.
- Medical advice.
- Card data storage.
- Stripe raw object rendering in the dashboard.
- Appointment scheduling source of truth.

The billing system can reference appointments, patients, and calls by ID, but it should not become their source of truth.

## Architecture

```text
apps/call-agent / apps/dashboard / apps/management-api
   |
   | create invoice / send invoice / read billing status
   v
apps/followup-service billing module
   |
   +--> contracts in packages/contracts
   +--> store: memory now, Supabase/Postgres next
   +--> provider: mock or Stripe
   +--> delivery: AgentPhone SMS / AgentMail email
   |
   v
Stripe hosted invoice
   |
   v
Stripe webhook
   |
   v
billing event + invoice status update
```

Near term, keep billing inside `apps/followup-service` because delivery and payment-link copy already live there. If billing grows past the hackathon scope, split it into `apps/billing-service`.

## Core Domain Model

### BillingAccount

Represents a patient-facing billing container.

Fields:

- `billing_account_id`
- `patient_id`
- `patient_display_name`
- `email`
- `phone_e164`
- `created_at`
- `updated_at`

For the demo, this can be derived from request payloads. In persistent storage, it should be a real table.

### BillingInvoice

Source of truth for a patient invoice.

Fields:

- `invoice_id`
- `billing_account_id`
- `patient_id`
- `appointment_id`
- `call_id`
- `invoice_type`: `copay | patient_balance | manual_charge`
- `status`: `draft | open | sent | paid | void | uncollectible`
- `subtotal_cents`
- `adjustment_cents`
- `amount_due_cents`
- `amount_paid_cents`
- `currency`
- `payment_url`
- `provider`: `mock | stripe`
- `provider_invoice_id`
- `provider_customer_id`
- `due_at`
- `sent_at`
- `paid_at`
- `voided_at`
- `created_at`
- `updated_at`

### BillingInvoiceLine

An invoice can contain one or more billable line items.

Fields:

- `line_id`
- `invoice_id`
- `line_type`: `copay | service | adjustment | discount`
- `description`
- `quantity`
- `unit_amount_cents`
- `amount_cents`
- `currency`
- `appointment_id`
- `created_at`

For the first copay workflow, create one line:

```text
line_type = copay
description = Copay for appointment with {provider_name}
amount_cents = appointment.copay_cents
```

### BillingPayment

Represents money movement or a provider payment object.

Fields:

- `payment_id`
- `invoice_id`
- `amount_cents`
- `currency`
- `status`: `pending | succeeded | failed | refunded`
- `provider`
- `provider_payment_id`
- `paid_at`
- `created_at`

For Stripe hosted invoices, this may be populated from invoice/payment webhooks.

### BillingEvent

Append-only audit/event log.

Fields:

- `event_id`
- `invoice_id`
- `provider`
- `provider_event_id`
- `event_type`
- `event_status`
- `occurred_at`
- `received_at`
- `raw_event`

This is the dedupe layer for webhooks and the audit trail for dashboard debugging.

## Current Implementation Mapping

Already built:

- `PaymentQuoteRequestSchema`
- `PaymentQuoteSchema`
- `createPaymentQuote()`
- mock payment provider
- Stripe hosted invoice provider
- `POST /payments/copay`
- `POST /payments/copay/followup`
- `POST /webhooks/stripe` for Stripe invoice paid/updated dashboard payloads
- payment link insertion into SMS/email templates
- in-memory payment quote idempotency
- in-memory Stripe webhook event dedupe

These should evolve as follows:

| Current name | Billing-system name |
| --- | --- |
| `PaymentQuoteRequest` | `CreateBillingInvoiceRequest` |
| `PaymentQuote` | `BillingInvoice` or `BillingInvoiceSummary` |
| `payment_quote_id` | `invoice_id` |
| `payment_quote.status` | `invoice.status` |
| `payment_url` | `payment_url` |
| `copay_cents` | invoice line amount |

We do not need to rename everything immediately. First add billing fields while keeping backward-compatible aliases for the current code path.

## State Machines

### Invoice

```text
draft
   |
   v
open
   |
   +--> sent
   |      |
   |      v
   |     paid
   |
   +--> void
   +--> uncollectible
```

Rules:

- `draft`: created locally but not finalized with provider.
- `open`: provider invoice exists and can be paid.
- `sent`: payment URL was delivered through SMS/email.
- `paid`: provider confirms payment.
- `void`: staff/provider cancels invoice.
- `uncollectible`: invoice is closed without payment.

### Delivery

```text
not_sent
   |
   v
sent
   |
   +--> failed
   +--> skipped_duplicate
```

Delivery status belongs to the message/send result, not to invoice payment status.

## Idempotency

### Invoice Creation Key

For copay invoices:

```text
patient_id + ":" + appointment_id + ":copay:" + amount_cents + ":" + currency
```

Rules:

- Same key returns the same invoice.
- Provider errors can be retried.
- Changing amount should create a new invoice or require explicit adjustment.

### Delivery Key

Reuse existing follow-up idempotency:

```text
call_id + ":" + channel + ":" + appointment_id + ":" + followup_reason
```

Rules:

- Same delivery request should not send duplicate SMS/email.
- Delivery idempotency is separate from invoice idempotency.

### Webhook Key

```text
provider + ":" + provider_event_id
```

Rules:

- Duplicate provider events are acknowledged and skipped.
- Unknown invoice events are stored for debugging, not dropped.

## API Design

### `POST /billing/invoices`

Creates or reuses an invoice.

Request:

```json
{
  "patient_id": "pat_emily_carter",
  "patient_display_name": "Emily Carter",
  "appointment_id": "appt_123",
  "call_id": "call_2026_05_17_001",
  "invoice_type": "copay",
  "recipient": {
    "phone_e164": "+13127098123",
    "email": "emily@example.com"
  },
  "lines": [
    {
      "line_type": "copay",
      "description": "Copay for appointment with Dr. Lisa Chen",
      "amount_cents": 2500,
      "currency": "USD"
    }
  ]
}
```

Response:

```json
{
  "invoice": {
    "invoice_id": "inv_001",
    "patient_id": "pat_emily_carter",
    "appointment_id": "appt_123",
    "status": "open",
    "amount_due_cents": 2500,
    "amount_paid_cents": 0,
    "currency": "USD",
    "payment_url": "https://invoice.stripe.com/i/test_123",
    "provider": "stripe",
    "provider_invoice_id": "in_test_123"
  }
}
```

### `POST /billing/invoices/{invoice_id}/send`

Sends the payment URL by SMS or email.

Request:

```json
{
  "channel": "sms",
  "language": "zh-CN",
  "call_id": "call_2026_05_17_001"
}
```

Response:

```json
{
  "invoice": { "...": "BillingInvoiceSummary" },
  "delivery": { "...": "FollowUpResult" }
}
```

### `POST /payments/copay/followup`

Keep this endpoint for current demo speed. Internally, it should become a convenience wrapper:

```text
Create copay invoice -> Send invoice link
```

### `GET /billing/patients/{patient_id}`

Returns patient billing overview for the dashboard.

Response:

```json
{
  "patient_id": "pat_emily_carter",
  "balance_cents": 2500,
  "currency": "USD",
  "invoices": [
    {
      "invoice_id": "inv_001",
      "appointment_id": "appt_123",
      "status": "open",
      "amount_due_cents": 2500,
      "amount_paid_cents": 0,
      "payment_url": "https://invoice.stripe.com/i/test_123"
    }
  ]
}
```

### `POST /webhooks/stripe`

Receives provider events.

Behavior:

- Verify Stripe signature.
- Deduplicate by Stripe event ID.
- Map Stripe invoice status to internal invoice status.
- Return dashboard-safe payment status JSON.
- Update invoice payment fields when persistent billing storage is added.
- Store raw event in `billing_events` when persistent billing storage is added.
- Return `200` for duplicates.

## Provider Strategy

### Mock

For local demo and tests.

- Creates stable `https://pay.test/readback/invoices/{invoice_id}` URLs.
- Simulates open/paid transitions in tests.

### Stripe

For real test-mode invoices.

Runtime flow:

1. Create or reuse customer.
2. Create invoice line items.
3. Create hosted invoice.
4. Finalize invoice.
5. Return hosted invoice URL.
6. Listen for invoice/payment webhooks.

Guardrails:

- Reject live secret keys by default.
- Metadata must include internal IDs:
  - `invoice_id`
  - `patient_id`
  - `appointment_id`
  - `call_id` when present
- Never expose raw Stripe event bodies directly to dashboard.

### Stripe Projects

Stripe Projects helps setup and credential sync only.

Runtime code must still read normal env vars:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `FOLLOWUP_PAYMENT_PROVIDER`

Do not make production code depend on `.projects` files.

Current audit:

- Stripe Projects is initialized for project `Readback Health`.
- CLI authentication is working.
- `stripe projects status --json` reports zero active providers, services, or plans.
- `stripe projects llm-context` reports no active provider-specific guidance.

Implication: we are using Stripe Projects as project/tooling infrastructure now, but not yet to provision runtime dependencies. The billing system design still needs to stand on normal app code, contracts, database tables, Stripe API calls, and env vars.

## Persistence

### billing_accounts

```sql
create table billing_accounts (
  id text primary key,
  patient_id text not null unique,
  patient_display_name text not null,
  email text,
  phone_e164 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

### billing_invoices

```sql
create table billing_invoices (
  id text primary key,
  billing_account_id text references billing_accounts(id),
  patient_id text not null,
  appointment_id text,
  call_id text,
  invoice_type text not null,
  idempotency_key text not null unique,
  status text not null,
  subtotal_cents integer not null,
  adjustment_cents integer not null default 0,
  amount_due_cents integer not null,
  amount_paid_cents integer not null default 0,
  currency text not null check (currency = 'USD'),
  payment_url text,
  provider text,
  provider_invoice_id text,
  provider_customer_id text,
  due_at timestamptz,
  sent_at timestamptz,
  paid_at timestamptz,
  voided_at timestamptz,
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

### billing_invoice_lines

```sql
create table billing_invoice_lines (
  id text primary key,
  invoice_id text not null references billing_invoices(id),
  line_type text not null,
  description text not null,
  quantity integer not null default 1,
  unit_amount_cents integer not null,
  amount_cents integer not null,
  currency text not null check (currency = 'USD'),
  appointment_id text,
  created_at timestamptz not null default now()
);
```

### billing_payments

```sql
create table billing_payments (
  id text primary key,
  invoice_id text not null references billing_invoices(id),
  amount_cents integer not null,
  currency text not null check (currency = 'USD'),
  status text not null,
  provider text not null,
  provider_payment_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
```

### billing_events

```sql
create table billing_events (
  id text primary key,
  invoice_id text,
  provider text not null,
  provider_event_id text not null unique,
  event_type text not null,
  event_status text,
  occurred_at timestamptz,
  received_at timestamptz not null default now(),
  raw_event jsonb not null
);
```

## Dashboard Contract

Dashboard should render billing state from internal contracts:

- Patient balance.
- Invoice list.
- Invoice amount.
- Invoice status.
- Last delivery status.
- Payment link.
- Paid timestamp.
- Provider reference for staff debugging.

Suggested UI states:

- `Draft`
- `Ready to send`
- `Invoice sent`
- `Payment open`
- `Paid`
- `Void`
- `Uncollectible`
- `Delivery failed`
- `Billing unavailable`

## Failure Handling

| Failure | Handling |
| --- | --- |
| Missing amount | Reject invoice creation |
| Duplicate copay creation | Return existing invoice |
| Provider invoice fails | Store invoice as failed/unavailable with error |
| Delivery fails | Keep invoice open, return failed delivery |
| Webhook duplicate | Ack and skip |
| Webhook unknown invoice | Store event for reconciliation |
| Paid event after void | Store event and flag reconciliation error |
| Amount mismatch from provider | Store event and flag reconciliation error |

## Build Order

1. Rename/add billing contracts while keeping current `PaymentQuote` compatibility.
2. Add `BillingInvoice`, `BillingInvoiceLine`, `BillingPayment`, and `BillingEvent` types.
3. Refactor `createPaymentQuote()` into `createBillingInvoice()` with copay wrapper.
4. Add invoice send endpoint that uses existing SMS/email providers.
5. Add Stripe webhook ingestion and dashboard-safe invoice status payloads.
6. Add memory-store support for full billing entities.
7. Add Supabase/Postgres store.
8. Add dashboard billing summary endpoint or management-api bridge.
9. Smoke test real Stripe test-mode invoice plus mock delivery.
10. Wire dashboard billing module.

## Acceptance Criteria

- Staff can create a copay invoice.
- Staff can send the invoice link by SMS or email.
- Duplicate create requests do not create duplicate invoices.
- Duplicate send requests do not send duplicate messages.
- Dashboard can show invoice status without reading Stripe payloads.
- Stripe webhook can move invoice to `paid`.
- Billing history can show multiple invoices for one patient.
- Patient balance is derived from invoices and payments.
