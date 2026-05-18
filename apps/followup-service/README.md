# Follow-up Service

Owner: Kuanze.

Owns AgentMail email, AgentPhone SMS, follow-up preference handling, idempotent follow-up delivery, and optional Stripe copay quote/payment-link work.

Current minimum path:

1. Receive an Alison-shaped `FollowUpRequest` over `handleFollowUpHttpRequest`.
2. Validate the shared contract from `packages/contracts`.
3. Resolve `sms` or `email`.
4. Claim an idempotency key.
5. Render deterministic appointment-confirmation copy.
6. Dispatch SMS through AgentPhone or email through AgentMail.
7. Store and return a `FollowUpResult`.

Copay invoice path:

1. `POST /payments/copay` creates a `PaymentQuote` with a hosted Stripe invoice URL.
2. `POST /payments/copay/followup` creates the copay invoice, attaches the quote to the follow-up request, and sends the SMS/email with the Stripe hosted invoice link.
3. The response includes `dashboard_payload`, which Jonathan can pass directly into the dashboard billing panel.
4. The patient opens the SMS link on Stripe's hosted invoice page and pays there.
5. `POST /webhooks/stripe` accepts Stripe invoice events, returns a paid/updated `dashboard_payload`, and sends a payment-success confirmation through the selected contact method when a copay invoice is paid.
6. `FOLLOWUP_PAYMENT_PROVIDER=mock` uses a stable demo URL. `FOLLOWUP_PAYMENT_PROVIDER=stripe` uses Stripe test mode and rejects live secret keys by default.

Persistence:

- `FOLLOWUP_STORE_PROVIDER=memory` is the default local/demo mode.
- `FOLLOWUP_STORE_PROVIDER=supabase` stores idempotency keys, follow-up results, and copay invoice status in Supabase/Postgres.
- Apply `supabase/migrations/*_followup_store.sql` before enabling Supabase persistence.
- Supabase mode requires `SUPABASE_URL` plus either `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY`.

Demo Stripe setup:

```bash
FOLLOWUP_PAYMENT_PROVIDER=stripe
FOLLOWUP_STORE_PROVIDER=supabase
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
STRIPE_SECRET_KEY=sk_test_...
STRIPE_REQUIRE_TEST_MODE=true
FOLLOWUP_DELIVERY_PROVIDER=mock
```

`FOLLOWUP_DELIVERY_PROVIDER=mock` keeps the first demo safe: it creates a real Stripe test invoice link without sending a real SMS/email. Switch delivery to `real` only when AgentPhone/AgentMail keys are ready.

Real SMS demo setup:

```bash
FOLLOWUP_PAYMENT_PROVIDER=stripe
FOLLOWUP_DELIVERY_PROVIDER=real
AGENTPHONE_API_KEY=...
AGENTPHONE_AGENT_ID=...
AGENTPHONE_NUMBER_ID=...
AGENTMAIL_API_KEY=...
AGENTMAIL_INBOX_ID=...
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

The Alison payload must include `requested_channel: "sms"` and `recipient.phone_e164`. The service sends the Stripe hosted invoice link to that phone number.

Demo request from Alison:

```bash
curl -X POST http://localhost:3002/payments/copay/followup \
  -H "Content-Type: application/json" \
  --data-binary @packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json
```

Dashboard handoff shape:

```json
{
  "dashboard_payload": {
    "event_type": "copay_invoice_sent",
    "call_id": "call_2026_05_17_001",
    "patient": {
      "patient_id": "pat_emily_carter",
      "display_name": "Emily Carter",
      "preferred_contact_method": "sms"
    },
    "appointment": {
      "appointment_id": "appt_123",
      "provider_name": "Dr. Lisa Chen",
      "location_name": "Downtown Clinic"
    },
    "billing": {
      "invoice_id": "pq_001",
      "invoice_type": "copay",
      "amount_due_cents": 2500,
      "amount_paid_cents": 0,
      "currency": "USD",
      "status": "open",
      "payment_url": "https://invoice.stripe.com/i/test_123",
      "provider": "stripe",
      "provider_invoice_id": "in_test_123"
    },
    "delivery": {
      "channel": "sms",
      "status": "sent",
      "provider": "mock"
    }
  }
}
```

Stripe paid webhook handoff shape:

```json
{
  "ok": true,
  "duplicate": false,
  "handled": true,
  "event_type": "invoice.paid",
  "dashboard_payload": {
    "event_type": "copay_invoice_paid",
    "call_id": "call_2026_05_17_001",
    "patient": {
      "patient_id": "pat_emily_carter",
      "display_name": "Emily Carter"
    },
    "appointment": {
      "appointment_id": "appt_123",
      "provider_name": "Dr. Lisa Chen",
      "location_name": "Downtown Clinic"
    },
    "billing": {
      "invoice_id": "pq_001",
      "invoice_type": "copay",
      "amount_due_cents": 2500,
      "amount_paid_cents": 2500,
      "currency": "USD",
      "status": "paid",
      "payment_url": "https://invoice.stripe.com/i/test_123",
      "provider": "stripe",
      "provider_invoice_id": "in_test_123",
      "paid_at": "2026-05-17T16:08:10.000Z"
    },
    "delivery": {
      "channel": "sms",
      "status": "sent",
      "provider": "mock"
    }
  },
  "confirmation_delivery": {
    "channel": "sms",
    "status": "sent",
    "provider": "mock"
  }
}
```

For SMS, the destination is always `recipient.phone_e164` from the payload. The sender is selected by AgentPhone from `AGENTPHONE_AGENT_ID` and, when provided, `AGENTPHONE_NUMBER_ID`.

Run locally:

```bash
pnpm --filter @readback/followup-service dev
```

Run in demo deploy mode:

```bash
pnpm --filter @readback/followup-service start
```

Deployment notes:

- The service listens on `PORT` when the host provides it, then falls back to `FOLLOWUP_SERVICE_PORT`, then `3002`.
- Set `CORS_ALLOWED_ORIGINS` to Jonathan's dashboard origin, for example `https://dashboard-demo.example.com`.
- Keep `FOLLOWUP_PAYMENT_PROVIDER=stripe` and `FOLLOWUP_DELIVERY_PROVIDER=mock` for the safest first hosted demo: Stripe creates real test invoices, SMS/email delivery is simulated.

Endpoints:

- `GET /health`
- `POST /followups`
- `POST /payments/copay`
- `POST /payments/copay/followup`
- `POST /webhooks/agentphone`
- `POST /webhooks/sms`
- `POST /webhooks/stripe`

AgentPhone webhooks acknowledge inbound `agent.message` and `agent.call_ended` events. If `AGENTPHONE_WEBHOOK_SECRET` is configured, requests must include valid AgentPhone webhook signature headers.
Stripe webhooks acknowledge invoice events. If `STRIPE_WEBHOOK_SECRET` is configured, requests must include a valid `Stripe-Signature` header.

Allowed paths:

- `apps/followup-service/**`
- `packages/contracts/**` only when changing shared payloads
