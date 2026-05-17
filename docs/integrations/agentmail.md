# AgentMail Integration Notes

Source docs:

- AgentMail welcome: `https://docs.agentmail.to/welcome`
- AgentMail quickstart: `https://docs.agentmail.to/quickstart`
- AgentMail inboxes: `https://docs.agentmail.to/inboxes`
- AgentMail messages: `https://docs.agentmail.to/messages`

## Role In This Project

AgentMail is used for email follow-up after:

- Appointment confirmation.
- Safe escalation/routing follow-up.

Kuanze owns this adapter.

## API Basics

AgentMail models email around:

```text
Organization
  |
  v
Inbox
  |
  v
Thread
  |
  v
Message
```

An inbox is the sending identity. A message is the API representation of an email and belongs to a thread.

## Required Env

```text
AGENTMAIL_API_BASE_URL=https://api.agentmail.to/v0
AGENTMAIL_API_KEY=
AGENTMAIL_INBOX_ID=markma@agentmail.to
AGENTMAIL_FROM_EMAIL=markma@agentmail.to
AGENTMAIL_WEBHOOK_URL=
AGENTMAIL_WEBHOOK_SECRET=
```

`AGENTMAIL_INBOX_ID` is required by the send API. The AgentMail docs explain that an inbox is the sending identity, and their examples use the inbox email address as `inbox_id`, so use `markma@agentmail.to` for the demo sender inbox.

## Send Message Shape

The messages docs describe:

```text
messages.send(inbox_id, to, subject, text, html?, cc?, bcc?, reply_to?, labels?, attachments?)
```

For this project, send both plain text and HTML:

- `text`: required fallback for all email clients.
- `html`: optional but recommended for deliverability and formatting.

## Adapter Rules

The AgentMail adapter should:

- Read `AGENTMAIL_API_KEY` and `AGENTMAIL_INBOX_ID` from shared config.
- Render both `text` and `html` from deterministic templates.
- Return `provider: "agentmail"` for email results.
- Normalize `message_id` and any `thread_id` into internal delivery metadata.
- Hide AgentMail-specific payloads from `packages/contracts`.
- Treat SDK or HTTP 4xx/5xx errors as `status: "failed"`.

## Message Labels

Use labels if they are easy to wire:

```text
readback-health
followup
appointment-confirmation
clinical-routing
```

Labels are useful for debugging inbox history but are not required for P0.

## Do Not Do

- Do not generate arbitrary patient-facing email copy with an LLM in the send path.
- Do not expose raw AgentMail thread/message objects through shared contracts.
- Do not block SMS delivery if email fails, or block email delivery if SMS fails.
