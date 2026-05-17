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

For SMS, the destination is always `recipient.phone_e164` from the payload. The sender is selected by AgentPhone from `AGENTPHONE_AGENT_ID` and, when provided, `AGENTPHONE_NUMBER_ID`.

Run locally:

```bash
pnpm --filter @readback/followup-service dev
```

Endpoints:

- `GET /health`
- `POST /followups`
- `POST /webhooks/agentphone`
- `POST /webhooks/sms`

AgentPhone webhooks acknowledge inbound `agent.message` and `agent.call_ended` events. If `AGENTPHONE_WEBHOOK_SECRET` is configured, requests must include valid AgentPhone webhook signature headers.

Allowed paths:

- `apps/followup-service/**`
- `packages/contracts/**` only when changing shared payloads
