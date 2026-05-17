# AgentPhone Integration Notes

Source docs:

- AgentPhone welcome: `https://docs.agentphone.ai/welcome`
- AgentPhone API reference: `https://docs.agentphone.ai/api-reference`
- AgentPhone agents guide: `https://docs.agentphone.ai/documentation/guides/agents`

## Role In This Project

AgentPhone is used for:

- Patient phone leg.
- SMS follow-up.
- Future inbound callback handling if time allows.

Kuanze owns the SMS follow-up adapter. Alison owns live call orchestration.

## API Basics

- Base URL: `https://api.agentphone.ai/v1`
- Auth: Bearer token.
- All endpoints return JSON.
- Core resources include agents, phone numbers, conversations, calls, and webhooks.

## Required Env

```text
AGENTPHONE_API_BASE_URL=https://api.agentphone.ai/v1
AGENTPHONE_API_KEY=
AGENTPHONE_AGENT_ID=
AGENTPHONE_NUMBER_ID=
AGENTPHONE_WEBHOOK_URL=
AGENTPHONE_WEBHOOK_SECRET=
```

## Agent And Number Notes

AgentPhone agents can own attached phone numbers. The agents guide shows attaching a number to an agent with:

```text
POST /v1/agents/{agent_id}/numbers
```

Request body:

```json
{
  "numberId": "num_xyz789"
}
```

For this project, keep both `AGENTPHONE_AGENT_ID` and `AGENTPHONE_NUMBER_ID` explicit so setup is visible and reproducible.

## Tested Demo Route

Use SMS only for schedule confirmations.

Working sender:

```text
15706825866
AGENTPHONE_NUMBER_ID=cmpa3hfz9041xjz0050rarzb2
```

Do not use the shared iMessage number for the follow-up module. API sends from `+14126543597` returned AgentPhone `502` during testing. Do not use `+16185646108` for outbound SMS until 10DLC is enabled; it returned `403`.

## Outbound SMS Readiness

AgentPhone supports inbound SMS immediately, but outbound SMS from US 10-digit numbers may require 10DLC registration before sends are allowed. If `POST /v1/messages` returns `403`, verify:

- The API key belongs to the account that owns the agent and number.
- The `AGENTPHONE_AGENT_ID` has the `AGENTPHONE_NUMBER_ID` attached.
- Outbound SMS / 10DLC registration is enabled for the number in AgentPhone.

## Webhooks

AgentPhone docs describe real-time webhook events including:

- `agent.message`
- `agent.call_ended`

Webhook handling is not required for the first follow-up send path, but the env shape includes `AGENTPHONE_WEBHOOK_URL` and `AGENTPHONE_WEBHOOK_SECRET` so Alison/Kuanze can wire callbacks later.

Local receiver paths:

```text
POST /webhooks/agentphone
POST /webhooks/sms
```

Use `/webhooks/sms` if configuring through the AgentPhone dashboard field shown as `https://your-server.com/webhooks/sms`.

AgentPhone sends HMAC signature headers:

```text
X-Webhook-Signature
X-Webhook-Timestamp
X-Webhook-ID
X-Webhook-Event
```

When `AGENTPHONE_WEBHOOK_SECRET` is set, the follow-up service verifies signatures and rejects invalid requests. Duplicate `X-Webhook-ID` values are acknowledged without reprocessing.

## Adapter Rules

The AgentPhone adapter should:

- Read only from env/config, not from hardcoded IDs.
- Normalize AgentPhone responses into `FollowUpResult`.
- Return `provider: "agentphone"` for SMS results.
- Hide provider-specific response fields from `packages/contracts`.
- Surface provider failures as `status: "failed"` with an error code/message.

## Do Not Do

- Do not make AgentPhone response payloads part of shared contracts.
- Do not couple SMS follow-up to live voice call state.
- Do not send duplicate SMS on retries. Always check idempotency first.
