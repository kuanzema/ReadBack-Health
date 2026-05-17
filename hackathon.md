# Hackathon Team Guide

## Goal

Ship one demo that works end to end for a 3-person team:

`Chinese-speaking patient calls -> system translates for staff -> staff replies in English -> patient hears Chinese -> appointment is confirmed -> follow-up goes out by SMS/email -> anything uncertain escalates.`

This guide is the working agreement for the team and for all Codex/Claude sessions.

## Technology Stack

This is a one-day hackathon stack. Use the minimum tools needed to make the live loop work.

### Core
- **Package manager:** `pnpm` workspaces.
- **Language:** TypeScript everywhere possible.
- **Runtime:** Node.js services.
- **Monorepo:** `apps/` and `packages/`.
- **Contracts:** TypeScript plus Zod schemas in `packages/contracts/`.
- **Structured data:** Supabase/Postgres for patients, appointments, call sessions, transcript events, follow-up logs, and operator actions.
- **Memory/context:** Supermemory for summaries, preferences, language history, and frustration notes.
- **Identity and appointments:** keep in Supabase/Postgres, not in memory storage.

### Alison: Call Agent
- **App:** `apps/call-agent`.
- **Voice bridge:** OpenAI Realtime.
- **Primary model:** `gpt-realtime-2`.
- **Translation option:** `gpt-realtime-translate` only if the direct translation path is faster to wire for Chinese <-> English.
- **Patient phone leg:** AgentPhone.
- **Service shape:** small Node.js + TypeScript service owning per-`call_id` session state.
- **Staff audio:** WebRTC or streamed audio relay, whichever is fastest to prove live.
- **Escalation:** plain config in `docs/escalation-rules.md` or `packages/config/`, not retrieval.

### Kuanze: Follow-up and Payments
- **App:** `apps/followup-service`.
- **Email:** AgentMail.
- **SMS:** AgentPhone.
- **Service shape:** Node.js + TypeScript.
- **Stripe:** P2 only for copay quote, payment link, or display. Do not put Stripe in the critical path.

### Jonathan: Dashboard and Management
- **Apps:** `apps/dashboard` and `apps/management-api`.
- **Frontend:** Next.js, React, Tailwind CSS, shadcn/ui.
- **Live updates:** SSE first. Use WebSocket only if simple SSE cannot support the demo.
- **Management actions:** simple HTTP endpoints keyed by `call_id`.

### Python Policy
- Do not split the product into Python services by default.
- Python is allowed for speed if it is clearly faster for one-off audio experiments, data generation, or test scripts.
- If Python is used, keep it in `scripts/python/`, create a local `.venv`, and add a small `requirements.txt` beside the script.
- Do not make Python part of the critical demo path unless TypeScript blocks the team.

#### Hackathon deviation: `api/` is Python (FastAPI)

The repo currently ships a working FastAPI backend at `api/`. This was built in the `call-my-agent` predecessor project and migrated wholesale to preserve verified-live integrations (Supermemory v3, AgentPhone hosted-agent mode, the call-state machine, semantic search during calls). It serves the dashboard via `NEXT_PUBLIC_API_URL=http://localhost:8000`.

- Treat `api/` as the **single demo backend** for the hackathon.
- The TS apps under `apps/call-agent`, `apps/management-api`, and `apps/followup-service` remain as ownership placeholders for a post-hackathon split.
- Do not add new Python services. Do not let `api/` grow past the demo surface.
- Env vars: the Python service reads names like `SUPABASE_SERVICE_ROLE_KEY`, `AGENTPHONE_FROM_NUMBER_ID`, `AGENTMAIL_FROM_ADDRESS`. The TS-monorepo `.env.example` carries both Python and TS naming styles in parallel; see comments in `.env.example`.

### Optional, Not Core
- **Moss:** only if there is a real retrieval use case.
- **Browser Use or Playwright:** only if the demo truly needs scheduler automation.
- **LiveKit:** only if the telephony/audio path forces it.

### Sponsor Technology Coverage

Include every sponsor technology intentionally, but do not let sponsor coverage turn into service sprawl.

| Technology | Demo role | Critical path? | Owner |
| --- | --- | --- | --- |
| OpenAI Realtime | bilingual voice bridge with `gpt-realtime-2` or `gpt-realtime-translate` | Yes | Alison |
| AgentPhone | patient phone leg and SMS follow-up | Yes | Alison / Kuanze |
| AgentMail | email follow-up | Yes | Kuanze |
| Supabase/Postgres | structured data for patients, appointments, calls, transcripts, follow-up logs, operator actions | Yes | Shared |
| Supermemory | call summaries, preferences, language history, frustration notes | Yes, but lightweight | Alison / Jonathan |
| Stripe | copay quote, payment link, or display-only payment status | No, P2 | Kuanze |
| Moss | retrieval over docs or clinic policy only if needed | No | Shared |
| Browser Use / Playwright | scheduler automation or E2E demo verification only if needed | No | Jonathan |
| LiveKit | audio routing only if AgentPhone/OpenAI path needs it | No | Alison |

### Do Not Do
- No Python split unless absolutely necessary.
- No Stripe in the critical path.
- No Moss in the critical path.
- No multi-service sprawl just to satisfy sponsor count.

The practical stack is:

`pnpm + TypeScript + Next.js + Node services + Zod contracts + Supabase + OpenAI Realtime + AgentPhone + AgentMail + Supermemory`

## Team Ownership

### Alison: Call Agent
- Owns the live call flow.
- Owns realtime translation, call state, escalation, and call summary generation.
- Owns the patient/staff conversation loop and the handoff to human.
- Must not own dashboard UI details or follow-up delivery logic.

### Kuanze: Follow-up and Payments
- Owns email, SMS, and Stripe.
- Owns asking for follow-up preference: `sms` or `email`.
- Owns delivery adapters, payment/copay display, and confirmation messages.
- Must not own call orchestration or dashboard state management.

### Jonathan: Dashboard and Management
- Owns the operator dashboard and management system.
- Owns transcript display, call status, escalation view, patient context display, and management actions.
- Owns the operator-facing control plane.
- Must not own call translation logic or message delivery logic.

## Monorepo Shape

Use one repo with `apps/` and `packages/`.

```text
apps/
  call-agent/          # Alison
  dashboard/           # Jonathan
  followup-service/    # Kuanze
  management-api/      # shared admin/control endpoints if needed

packages/
  contracts/           # shared TypeScript types, Zod schemas, sample payloads
  domain/              # pure business rules, enums, helpers
  config/              # env parsing, shared config
  fixtures/            # fake patients, doctors, call scenarios

docs/
  demo-script.md
  escalation-rules.md
  architecture.md
  env.md
```

## Concurrency Model

Yes, multiple calls at the same time are feasible in this guide, but only if every service is built as `per-call session state`, never as one global in-memory call flow.

The rule is:

- one live agent session per `call_id`
- one event stream partition per `call_id`
- one follow-up workflow per `call_id`
- one dashboard card per active `call_id`
- zero singleton mutable state for the active call

This means the system can handle:
- multiple patient calls at the same time
- multiple translation sessions at the same time
- multiple follow-up jobs at the same time
- one operator supervising several calls, then taking over one if needed

For the hackathon, target:
- `P0`: architecture supports many calls
- demo live: show at most `2` concurrent calls

That is the right bar for a 3-person team.

## Rule Zero

No cross-team integration happens through ad hoc Slack messages or screenshots.

Every shared interface must exist in `packages/contracts/` as:
- a TypeScript type
- a JSON example payload
- a short Markdown note if the shape is not obvious

If Alison changes a payload that Jonathan or Kuanze consume, the contract changes first.

## Shared IDs and Format Rules

Use these conventions everywhere:

- IDs are strings, not integers.
- Timestamps are ISO 8601 UTC strings.
- Language tags use BCP 47 when possible: `en`, `zh`, `zh-CN`.
- Currency is integer cents, never floats.
- Phone numbers use E.164 format.
- Do not pass raw model output across service boundaries.
- Do not invent optional fields casually. If a field is unstable, mark it optional in the contract.

Canonical IDs:
- `call_id`
- `patient_id`
- `appointment_id`
- `operator_id`
- `message_id`
- `payment_quote_id`

## Shared Data Shapes

These are the minimum shapes the team should agree on first.

### 1. Patient Lookup Response

This is the context Alison needs after collecting `name` and `date_of_birth`.

```json
{
  "patient_id": "pat_emily_carter",
  "full_name": "Emily Carter",
  "date_of_birth": "1987-03-14",
  "preferred_language": "zh-CN",
  "preferred_contact_method": "sms",
  "phone_e164": "+14155550123",
  "email": "emily@example.com",
  "notes": [
    "Prefers morning appointments",
    "Needs Mandarin follow-up"
  ],
  "upcoming_appointments": [
    {
      "appointment_id": "appt_123",
      "provider_name": "Dr. Lisa Chen",
      "location_name": "Downtown Clinic",
      "start_at": "2026-05-17T16:20:00Z",
      "status": "scheduled"
    }
  ]
}
```

### 2. Call Session

This is the top-level object everyone references.

```json
{
  "call_id": "call_2026_05_17_001",
  "agent_id": "agent_mandarin_frontdesk_01",
  "status": "active",
  "patient_id": "pat_emily_carter",
  "assigned_operator_id": "op_alison",
  "queue_state": "in_progress",
  "source_language": "zh-CN",
  "staff_language": "en",
  "started_at": "2026-05-17T16:00:00Z",
  "escalation": {
    "is_escalated": false,
    "reason": null
  }
}
```

### 3. Transcript Turn

This is the atomic event that Jonathan’s dashboard renders.

```json
{
  "call_id": "call_2026_05_17_001",
  "turn_id": "turn_0007",
  "speaker": "patient",
  "source_language": "zh-CN",
  "source_text": "我想确认我今天的预约。",
  "translated_language": "en",
  "translated_text": "I want to confirm my appointment today.",
  "started_at": "2026-05-17T16:00:14Z",
  "finalized_at": "2026-05-17T16:00:16Z",
  "confidence": 0.95
}
```

### 4. Appointment Option

This is what the call agent or dashboard uses to confirm a slot.

```json
{
  "appointment_id": "appt_123",
  "provider_id": "prov_chen",
  "provider_name": "Dr. Lisa Chen",
  "location_id": "loc_downtown",
  "location_name": "Downtown Clinic",
  "start_at": "2026-05-17T16:20:00Z",
  "end_at": "2026-05-17T16:40:00Z",
  "appointment_type": "follow_up",
  "status": "scheduled",
  "copay_cents": 2500,
  "currency": "USD"
}
```

### 5. Escalation Event

This is how Alison tells Jonathan the call needs a human.

```json
{
  "call_id": "call_2026_05_17_001",
  "event_type": "escalation_triggered",
  "triggered_at": "2026-05-17T16:03:20Z",
  "reason_code": "clinical_uncertainty",
  "reason_detail": "Caller asked whether to stop a medication before a procedure.",
  "recommended_action": "human_takeover"
}
```

### 6. Follow-up Request

This is the handoff from Alison to Kuanze.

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

### 7. Follow-up Result

This is what Kuanze sends back for the dashboard.

```json
{
  "call_id": "call_2026_05_17_001",
  "message_id": "msg_987",
  "channel": "sms",
  "status": "sent",
  "sent_at": "2026-05-17T16:04:10Z",
  "provider": "agentphone"
}
```

### 8. Payment Quote

Keep Stripe out of the critical path. If used, use a simple quote shape.

```json
{
  "payment_quote_id": "pq_001",
  "patient_id": "pat_emily_carter",
  "appointment_id": "appt_123",
  "copay_cents": 2500,
  "currency": "USD",
  "status": "estimated"
}
```

## API Boundaries

Keep service boundaries narrow.

### Alison publishes
- `CallSession`
- `TranscriptTurn`
- `EscalationEvent`
- `FollowUpRequest`

### Kuanze publishes
- `FollowUpResult`
- `PaymentQuote`

### Jonathan consumes
- all of the above for the dashboard

### Jonathan may publish
- operator actions:
  - `take_over_call`
  - `end_call`
  - `resend_followup`
  - `mark_resolved`

## Event Bus Contract

For the hackathon, one shared event stream is enough. Use WebSocket or SSE.

Every event should look like this:

```json
{
  "event_id": "evt_001",
  "event_type": "transcript_turn_finalized",
  "agent_id": "agent_mandarin_frontdesk_01",
  "call_id": "call_2026_05_17_001",
  "created_at": "2026-05-17T16:00:16Z",
  "payload": {}
}
```

Recommended `event_type` values:
- `call_started`
- `patient_identified`
- `transcript_turn_partial`
- `transcript_turn_finalized`
- `appointment_options_loaded`
- `appointment_confirmed`
- `followup_requested`
- `followup_sent`
- `escalation_triggered`
- `operator_joined`
- `call_ended`

## Concurrency Requirements

These requirements are mandatory if you want simultaneous calls to work.

### Alison: Call Agent
- The call agent must create a fresh runtime context per `call_id`.
- No module-level variable may store the current caller, current transcript, or current language.
- Audio routing, translation state, and escalation state must all be scoped by `call_id`.

### Kuanze: Follow-up and Payments
- Follow-up jobs must be idempotent per `call_id` and `channel`.
- SMS/email sending must not assume only one active call exists.
- Stripe or copay lookup must be read from the appointment or patient context, never from a shared mutable cache keyed only by patient name.

### Jonathan: Dashboard and Management
- The dashboard must render an `active calls` list, not only one call detail page.
- Each card should be keyed by `call_id`.
- The operator can inspect several calls, but `take over` should lock onto one `call_id`.

## Dashboard Minimum Shape

Jonathan should plan for these operator-facing views:

- `Active Calls List`
- `Selected Call Detail`
- `Escalation Queue`
- `Follow-up Status`

Suggested active call card shape:

```json
{
  "call_id": "call_2026_05_17_001",
  "agent_id": "agent_mandarin_frontdesk_01",
  "patient_label": "Emily Carter",
  "source_language": "zh-CN",
  "status": "active",
  "queue_state": "in_progress",
  "is_escalated": false,
  "last_translated_text": "I want to confirm my appointment today.",
  "updated_at": "2026-05-17T16:00:16Z"
}
```

## Division of Files

Each person should mostly stay inside their owned paths.

### Alison
- `apps/call-agent/**`
- may edit `packages/contracts/**` only when changing a shared payload

### Kuanze
- `apps/followup-service/**`
- may edit `packages/contracts/**` only when changing a shared payload

### Jonathan
- `apps/dashboard/**`
- `apps/management-api/**`
- may edit `packages/contracts/**` only when changing a shared payload

### Shared
- `packages/contracts/**`
- `packages/domain/**`
- `packages/fixtures/**`

## Codex / Claude Working Agreement

All team members are using AI coding agents, so prompt discipline matters.

### Before asking Codex/Claude to code
- point it to this file
- point it to the owner path only
- point it to the relevant contract file
- tell it what files it is allowed to edit

### Prompt template

```text
You own <path>.
Do not edit files outside <path> and packages/contracts unless explicitly required.
Use the existing shared contracts as the source of truth.
If a contract is missing, add it to packages/contracts first.
Do not invent new payload shapes in local files.
```

### Hard rules for AI-assisted work
- No one edits another person’s app without explicit approval.
- No one changes a shared contract silently.
- No one merges raw AI output without running the local path they changed.
- If the AI wants to rename fields, stop and decide as a team first.

## Build Order

### P0
- lock contracts in `packages/contracts`
- get one fake patient lookup working
- get one live call session working
- get one transcript event rendering on the dashboard
- prove that a second call session can exist without breaking the first one

### P1
- confirm one appointment
- send one SMS or email in the patient's language
- save one call summary
- render two active calls at once in the dashboard

### P2
- add escalation path
- add Stripe/copay if time remains
- add polish, metrics, and better management controls

## Demo Scope

Do not build a giant system.

The required demo is:
- one patient call in Chinese
- one staff operator view in English
- one confirmed appointment
- one follow-up message
- one escalation path

The system design must support concurrent calls even if the main live demo focuses on one call at a time.

The stretch demo is:
- two live calls at the same time
- one routine call and one escalated call
- operator dashboard showing both at once

Anything else is extra.

## First Commits the Team Should Make

1. Create `apps/` and `packages/`.
2. Create `packages/contracts/README.md`.
3. Add JSON examples for the 8 shared shapes above.
4. Create one fake patient fixture.
5. Create one end-to-end happy path fixture:
   `patient calls -> appointment confirmed -> SMS sent`.

## Final Rule

If something is unclear, simplify the product before expanding the tech.

For this hackathon, the winning move is not maximum architecture. The winning move is one clean loop that works live.
