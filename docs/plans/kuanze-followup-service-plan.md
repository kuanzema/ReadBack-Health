# Kuanze Follow-up Service Plan

Generated for branch: `kuanze-followup-payments`

## Goal

Build the follow-up and payment slice for the hackathon demo:

```text
Appointment confirmed
   |
   v
FollowUpRequest
   |
   v
apps/followup-service
   |
   +--> SMS via AgentPhone
   +--> email via AgentMail
   +--> optional Stripe quote/payment link later
   |
   v
FollowUpResult
   |
   v
Dashboard follow-up status
```

This service is not responsible for call orchestration, translation, or dashboard state. It owns the final patient communication after an appointment is confirmed or an escalation follow-up is needed.

## Scope

### P0: Demo-Critical

- Define `FollowUpRequest`, `FollowUpResult`, and `PaymentQuote` contracts in `packages/contracts`.
- Add JSON examples for SMS, email, sent result, failed result, and payment quote.
- Implement `sendFollowUp(request)` in `apps/followup-service`.
- Support `sms` and `email` channels.
- Generate localized copy for `en` and `zh-CN`.
- Enforce idempotency with:

```text
idempotency_key = call_id + ":" + channel + ":" + appointment_id
```

- Return a `FollowUpResult` for the dashboard.
- Start with mock provider adapters so the demo works even if sponsor keys are missing.
- Add AgentPhone and AgentMail adapters behind the same provider interface.

### P1: Strong Demo

- Persist follow-up logs in Supabase/Postgres when shared DB setup is ready.
- Add retry-safe statuses: `pending`, `sent`, `failed`, `skipped_duplicate`.
- Add safe escalation follow-up copy for clinical routing.
- Expose a simple HTTP endpoint:

```text
POST /followups/send
```

### P2: Optional Cherry On Top

- Add Stripe copay quote or payment link.
- Add resend endpoint for Jonathan:

```text
POST /followups/resend
```

Do not put Stripe in the critical path. Payment is the last cherry on top after SMS, email, idempotency, provider adapters, and dashboard-visible follow-up status all work.

## Not In Scope

- No call orchestration.
- No OpenAI Realtime integration.
- No dashboard UI.
- No real clinical advice.
- No full billing flow or payment collection.
- No retry queue unless direct provider calls are unstable during testing.

## What Already Exists

- Ownership boundary: `apps/followup-service/**`.
- Shared contract rule: `packages/contracts/**` must be updated before local payloads.
- Env shape for AgentPhone, AgentMail, Supabase, and Stripe in `.env.example`.
- Monorepo skeleton and TypeScript workspace.

## Provider Docs Pass Before Coding

Do this before implementing real provider adapters. Mock adapters can be built first, but real AgentPhone, AgentMail, Supabase, and Stripe code should map directly to official docs.

### AgentPhone

Docs facts to preserve:

- Base URL: `https://api.agentphone.ai/v1`.
- Auth: `Authorization: Bearer YOUR_API_KEY`.
- Core resources: agents, phone numbers, conversations, calls, webhooks.
- Webhooks can deliver `agent.message` and `agent.call_ended`.
- Phone numbers attach to agents with an agent ID and number ID.

Implementation implication:

- Keep `AGENTPHONE_AGENT_ID`, `AGENTPHONE_NUMBER_ID`, and `AGENTPHONE_PHONE_NUMBER`.
- Adapter should normalize AgentPhone responses into `FollowUpResult`.
- Do not expose AgentPhone-specific response fields in `packages/contracts`.

### AgentMail

Docs facts to preserve:

- `AGENTMAIL_API_KEY` is required.
- Sending uses an inbox as the sender.
- `inbox_id` is the "from" inbox.
- `messages.send` needs `inbox_id`, `to`, `subject`, and `text`; `html` is optional but useful.
- AgentMail recommends both `text` and `html` for deliverability.

Implementation implication:

- Keep `AGENTMAIL_INBOX_ID`.
- Email templates should render both plain text and HTML.
- Adapter should return `message_id` and normalize errors.

### Supabase/Postgres

Docs facts to preserve:

- Insert accepts one object or an array of rows.
- Inserted rows are not returned by default; call `.select()` if the service needs the inserted row.

Implementation implication:

- Follow-up log insert should call `.select().single()` only if the returned log row is needed.
- Use a unique constraint on `idempotency_key` when the DB schema exists.
- For tomorrow, memory store is acceptable until the shared Supabase schema is ready.

### Stripe

Docs facts to preserve:

- Payment Links are created from `line_items`.
- Each line item contains a price and quantity.
- Payment links are optional for this project.

Implementation implication:

- Keep Stripe behind `createPaymentQuote`.
- Do not call Stripe from `sendFollowUp`.
- If used, return `payment_url` on `PaymentQuote`, not on `FollowUpResult`.

## Architecture Review

### Recommended Shape

```text
packages/contracts
   |
   +--> followup schemas and exported types
   |
   v
apps/followup-service
   |
   +--> src/followup-service.ts      core orchestration
   +--> src/templates.ts             localized message rendering
   +--> src/idempotency.ts           idempotency key and duplicate guard
   +--> src/providers/mock.ts        reliable demo fallback
   +--> src/providers/agentphone.ts  SMS adapter
   +--> src/providers/agentmail.ts   email adapter
   +--> src/store/memory.ts          fallback in-memory log store
   +--> src/store/supabase.ts        P1 persistent log store
   +--> src/server.ts                P1 HTTP endpoint
```

### Data Flow

```text
FollowUpRequest
   |
   v
Zod validation
   |
   +--> invalid -> validation error result
   |
   v
derive idempotency key
   |
   +--> duplicate -> skipped_duplicate FollowUpResult
   |
   v
render message by channel + language + scenario
   |
   +--> unsupported language -> fallback to English + note
   |
   v
provider.send()
   |
   +--> AgentPhone SMS
   +--> AgentMail email
   +--> mock fallback
   |
   v
save follow-up log
   |
   v
FollowUpResult
```

### Opinionated Decisions

1. Use provider interfaces from day one.
   - Reason: mock delivery and real AgentPhone/AgentMail should be swappable without changing service logic.

2. Make templates deterministic.
   - Reason: this is healthcare-adjacent demo copy. Do not ask an LLM to generate arbitrary patient-facing follow-up text in the critical path.

3. Persist idempotency before provider send when using Supabase.
   - Reason: provider retries and browser double-clicks should not send duplicate SMS/email.

4. Keep payment quote separate from follow-up send.
   - Reason: Stripe is P2 and should not block SMS/email demo success. Build every other Kuanze feature first.

## Code Quality Review

### File Ownership

Kuanze should edit:

- `apps/followup-service/**`
- `packages/contracts/**` for follow-up shared schemas and examples
- `packages/fixtures/**` for demo follow-up requests/results

Avoid editing:

- `apps/call-agent/**`
- `apps/dashboard/**`
- `apps/management-api/**`, unless Jonathan explicitly asks for endpoint wiring

### Proposed Modules

```text
apps/followup-service/src/
  index.ts
  followup-service.ts
  idempotency.ts
  templates.ts
  errors.ts
  providers/
    types.ts
    mock.ts
    agentphone.ts
    agentmail.ts
  store/
    types.ts
    memory.ts
    supabase.ts
  server.ts
```

### Provider Interface

```ts
export type DeliveryProvider = {
  sendSms(input: SmsDeliveryInput): Promise<DeliveryProviderResult>;
  sendEmail(input: EmailDeliveryInput): Promise<DeliveryProviderResult>;
};
```

If AgentPhone and AgentMail have different return shapes, normalize them inside the adapter. Do not leak provider-specific payloads into shared contracts.

### Follow-up Statuses

Use a small explicit state machine:

```text
received
   |
   v
pending
   |
   +--> sent
   +--> failed
   +--> skipped_duplicate
```

Avoid vague statuses like `done` or `ok`.

## Contracts

### FollowUpRequest

Required fields:

- `call_id`
- `patient_id`
- `channel`: `sms | email`
- `language`: `en | zh-CN`
- `recipient`
- `appointment`
- `summary`

Channel-specific rules:

- SMS requires `recipient.phone_e164`.
- Email requires `recipient.email`.
- `appointment.appointment_id` is required for idempotency.
- `appointment.copay_cents` is optional, because Stripe/copay is last.

### FollowUpResult

Required fields:

- `call_id`
- `message_id`
- `channel`
- `status`
- `provider`
- `idempotency_key`
- `created_at`

Optional fields:

- `sent_at`
- `error_code`
- `error_message`

### PaymentQuote

Keep as its own contract:

- `payment_quote_id`
- `patient_id`
- `appointment_id`
- `copay_cents`
- `currency`
- `status`: `estimated | unavailable | link_created`
- `payment_url` optional

Payment quote implementation waits until all P0 and P1 follow-up work is working.

## API Design

### `POST /followups/send`

Input:

```json
{
  "call_id": "call_2026_05_17_001",
  "patient_id": "pat_emily_carter",
  "channel": "sms",
  "language": "zh-CN",
  "recipient": {
    "phone_e164": "+14155550123",
    "email": "emily@example.com"
  },
  "appointment": {
    "appointment_id": "appt_123",
    "provider_name": "Dr. Lisa Chen",
    "location_name": "Downtown Clinic",
    "start_at": "2026-05-17T16:20:00Z",
    "copay_cents": 2500,
    "currency": "USD"
  },
  "summary": "Appointment confirmed. Patient requested SMS confirmation in Chinese."
}
```

Output:

```json
{
  "call_id": "call_2026_05_17_001",
  "message_id": "msg_987",
  "channel": "sms",
  "status": "sent",
  "provider": "agentphone",
  "idempotency_key": "call_2026_05_17_001:sms:appt_123",
  "created_at": "2026-05-17T16:04:10Z",
  "sent_at": "2026-05-17T16:04:10Z"
}
```

## Template Plan

Keep templates in code first. No LLM generation in the delivery path.

### SMS English

```text
Redwood Family Health: Your appointment with {provider_name} is confirmed for {start_at} at {location_name}.
```

### SMS Chinese

```text
Redwood Family Health: 您与{provider_name}的预约已确认，时间是{start_at}，地点是{location_name}。
```

### Email English

Subject:

```text
Appointment Confirmation - {provider_name}
```

Body:

```text
Hi,

Your appointment with {provider_name} is confirmed for {start_at} at {location_name}.

Thank you,
Redwood Family Health
```

### Email Chinese

Subject:

```text
预约确认 - {provider_name}
```

Body:

```text
您好，

您与{provider_name}的预约已确认，时间是{start_at}，地点是{location_name}。

谢谢，
Redwood Family Health
```

## Test Review

### Test Framework

Use Vitest for packages and Node services once dependencies are installed.

### Code Path Coverage Diagram

```text
CODE PATH COVERAGE
==================
[+] packages/contracts/src/followup.ts
    |
    +--> [GAP] FollowUpRequest SMS valid example parses
    +--> [GAP] FollowUpRequest email valid example parses
    +--> [GAP] SMS without phone rejects
    +--> [GAP] email without email rejects
    +--> [GAP] FollowUpResult sent/failed/skipped_duplicate parses
    +--> [GAP] PaymentQuote parses without payment_url

[+] apps/followup-service/src/idempotency.ts
    |
    +--> [GAP] derives stable key from call_id + channel + appointment_id
    +--> [GAP] same request returns same key
    +--> [GAP] different channel returns different key

[+] apps/followup-service/src/templates.ts
    |
    +--> [GAP] renders English SMS
    +--> [GAP] renders Chinese SMS
    +--> [GAP] renders English email
    +--> [GAP] renders Chinese email
    +--> [GAP] falls back to English for unsupported language

[+] apps/followup-service/src/followup-service.ts
    |
    +--> [GAP] valid SMS request calls SMS provider
    +--> [GAP] valid email request calls email provider
    +--> [GAP] duplicate request skips provider call
    +--> [GAP] provider failure returns failed result
    +--> [GAP] validation failure does not call provider

[+] apps/followup-service/src/server.ts
    |
    +--> [GAP] POST /followups/send returns 200 for sent
    +--> [GAP] POST /followups/send returns 400 for invalid body
    +--> [GAP] POST /followups/send returns skipped_duplicate for repeat

USER FLOW COVERAGE
==================
[+] Appointment confirmed -> SMS follow-up
    +--> [GAP] [->E2E] request from call agent produces dashboard-visible result

[+] Appointment confirmed -> email follow-up
    +--> [GAP] [->E2E] request from dashboard/manual trigger produces email result

[+] Clinical escalation -> safe follow-up
    +--> [GAP] sends route-to-care-team copy, not medical advice

COVERAGE: 0/25 planned paths tested before implementation
```

### Required Tests

- `packages/contracts/src/followup.test.ts`
- `apps/followup-service/src/idempotency.test.ts`
- `apps/followup-service/src/templates.test.ts`
- `apps/followup-service/src/followup-service.test.ts`
- `apps/followup-service/src/server.test.ts` if HTTP is added

## Failure Modes

| Failure | Handling | Test required |
| --- | --- | --- |
| User double-clicks send | Idempotency key returns `skipped_duplicate` | Yes |
| AgentPhone timeout | Return `failed`, keep retry-safe log | Yes |
| AgentMail timeout | Return `failed`, keep retry-safe log | Yes |
| SMS request missing phone | Zod validation error, no provider call | Yes |
| Email request missing email | Zod validation error, no provider call | Yes |
| Unsupported language | Fall back to English and record warning | Yes |
| Supabase unavailable | Use memory store for local demo or return explicit failure | Yes |
| Stripe key missing | Payment quote is skipped, follow-up still sends | Yes |

Critical gap if skipped: duplicate sends. A patient getting two medical appointment messages during a live demo looks broken and unsafe.

## Performance Review

Expected volume is tiny: 1 to 2 demo calls. Performance risk is not throughput. The risk is slow provider calls blocking the UI.

Recommendation:

- Provider calls should have explicit timeouts.
- The HTTP endpoint should return a concrete failure result instead of hanging.
- Dashboard can show `pending` immediately if Jonathan wires optimistic UI later.

No caching needed.

## Build Order

1. Add contracts and JSON examples.
2. Add Vitest dependency and contract tests.
3. Add idempotency helper.
4. Add deterministic templates.
5. Add mock provider.
6. Add `sendFollowUp(request)` orchestration.
7. Add AgentPhone and AgentMail adapters.
8. Add memory store.
9. Add HTTP endpoint.
10. Add Supabase store only after shared Supabase schema exists.
11. Add resend endpoint if Jonathan needs it.
12. Add Stripe payment quote only after every non-payment feature is stable.

## Worktree Parallelization

Sequential implementation is best for Kuanze’s slice because most steps touch `apps/followup-service` and `packages/contracts`.

If splitting work:

| Step | Modules touched | Depends on |
| --- | --- | --- |
| Contracts | `packages/contracts` | - |
| Templates + idempotency | `apps/followup-service` | Contracts |
| Provider adapters | `apps/followup-service` | Contracts |
| HTTP endpoint | `apps/followup-service` | Service orchestration |
| Supabase store | `apps/followup-service`, shared DB schema | Contracts, DB |

Execution order:

```text
Contracts -> templates/idempotency -> mock service -> provider adapters -> HTTP -> Supabase -> Stripe
```

## TODO Candidates

1. Add `TODO`: decide whether `followup-service` owns persistence or writes through `management-api`.
   - Recommendation: for tomorrow, `followup-service` owns follow-up logs directly.

2. Add `TODO`: decide if dashboard should call `followup-service` directly or through `management-api`.
   - Recommendation: call directly for hackathon speed, wrap later if needed.

3. Add `TODO`: decide whether Chinese copy needs native-speaker review.
   - Recommendation: yes, before live demo if possible.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | - | - |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | - | - |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | DONE_WITH_CONCERNS | 25 planned test gaps before implementation, duplicate-send idempotency is the critical gap |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | - | Backend/service plan only |

**VERDICT:** Ready to implement if contracts and idempotency are built first.

## Completion Summary

- Step 0: Scope Challenge: scope accepted, Stripe deferred.
- Architecture Review: 1 critical design requirement, idempotency.
- Code Quality Review: provider adapter boundary required.
- Test Review: diagram produced, 25 gaps identified before implementation.
- Performance Review: low throughput risk, provider timeout risk.
- NOT in scope: written.
- What already exists: written.
- Failure modes: 1 critical gap if idempotency is skipped.
- Outside voice: skipped.
- Parallelization: mostly sequential.
- Lake Score: 8/10, complete enough for hackathon without overbuilding.
