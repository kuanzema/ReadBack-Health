# Crowd-Interactive Inbound Calls — Operator Guide

This is the "anyone in the audience can call the demo number" flow. It runs alongside the staff-outbound workflow described in [demo-script.md](demo-script.md).

## What it does

1. Caller dials `AGENTPHONE_FROM_NUMBER` (the inbound number already configured in `.env.local`).
2. Aria, the AI agent, greets and asks for the caller's first + last name.
3. If the name matches an existing patient → standard scheduling / confirmation flow.
4. If the name is NOT on file → Aria collects DOB + reason → creates the patient in Supabase → books an appointment.
5. **The new patient row fades in on the dashboard's left queue in real time** with a green "New" badge.
6. Escalations (clinical question, "let me talk to a human", billing) → Aria transfers the live call to `AGENTPHONE_TRANSFER_TO_NUMBER`.

## Setup checklist (one-time)

- [ ] Confirm `.env.local` has `AGENTPHONE_FROM_NUMBER`, `AGENTPHONE_AGENT_ID`, Supabase URL + service role key (already in place).
- [ ] Add to `.env.local`:
      ```
      AGENTPHONE_TRANSFER_TO_NUMBER=+1XXXXXXXXXX   # teammate's E.164 number
      AGENTPHONE_TRANSFER_TO_LABEL=Care team
      READBACK_TOOL_TOKEN=<a long random string>   # shared secret for the 4 tool routes
      ```
- [ ] Deploy or expose the dashboard publicly (ngrok / Vercel / fly.io). AgentPhone needs to reach the four `/api/voice/*` URLs.
- [ ] In the AgentPhone console (agent id from `AGENTPHONE_AGENT_ID`):
    1. Paste the contents of `INBOUND_SCRIPT_PROMPT` from [apps/call-agent/src/system-prompt.ts](../apps/call-agent/src/system-prompt.ts) as the agent's system prompt.
    2. Register four tools using the schemas in `TOOL_SCHEMAS`, pointing each at the dashboard URL listed in `TOOL_ROUTE_PATHS`.
    3. Add header `x-readback-tool-token: <your READBACK_TOOL_TOKEN>` to each tool.
    4. Wire the agent's transfer action to consume `transfer_to` from the `transfer_call` tool response.
    5. Confirm `AGENTPHONE_FROM_NUMBER` is attached.

## Day-of-demo workflow

1. Boot the dashboard. Verify the 10 seeded patients appear in the left queue.
2. Pull out your phone, call `AGENTPHONE_FROM_NUMBER` once as a smoke test. Hang up after Aria greets you.
3. Hand the phone number to the audience.
4. Watch the queue fill up live as people call.
5. Between sessions, run:
   ```bash
   pnpm tsx scripts/reset-crowd-patients.ts
   ```
   to clear crowd intakes back to the original 10 seeded rows.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Agent answers but tool calls fail | Token mismatch | Verify `x-readback-tool-token` header in AgentPhone matches `READBACK_TOOL_TOKEN` in `.env.local` |
| New patients don't appear live | Realtime not enabled | Run `select tablename from pg_publication_tables where pubname='supabase_realtime'` — should include `patients` |
| Browser console: "Supabase browser env missing" | Missing public env in deploy | Verify `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set in the hosting platform |
| `transfer_call` returns 503 `transfer_not_configured` | `AGENTPHONE_TRANSFER_TO_NUMBER` unset | Add it to `.env.local` and restart the dashboard |
| Crowd patient profile page shows blank chart | Expected — new intakes have no chart yet | Click in: chart note shows "New patient intake via phone" |

## Smoke tests (no phone needed)

```bash
# Existing patient lookup
curl -X POST http://localhost:3000/api/voice/lookup-patient \
  -H 'content-type: application/json' \
  -H "x-readback-tool-token: $READBACK_TOOL_TOKEN" \
  -d '{"first_name":"Harold","last_name":"Whitman"}'
# → {"match":true,"patient":{...}}

# Unknown name
curl -X POST http://localhost:3000/api/voice/lookup-patient \
  -H 'content-type: application/json' \
  -H "x-readback-tool-token: $READBACK_TOOL_TOKEN" \
  -d '{"first_name":"Nope","last_name":"Nobody"}'
# → {"match":false}

# Create a crowd patient — watch the dashboard queue update live
curl -X POST http://localhost:3000/api/voice/create-patient \
  -H 'content-type: application/json' \
  -H "x-readback-tool-token: $READBACK_TOOL_TOKEN" \
  -d '{"first_name":"Demo","last_name":"Caller","dob":"1990-01-01","reason":"shoulder pain"}'

# List next available slots
curl -X POST http://localhost:3000/api/voice/schedule-appointment \
  -H 'content-type: application/json' \
  -H "x-readback-tool-token: $READBACK_TOOL_TOKEN" \
  -d '{"list_only":true}'

# Transfer destination (smoke test)
curl -X POST http://localhost:3000/api/voice/transfer-call \
  -H 'content-type: application/json' \
  -H "x-readback-tool-token: $READBACK_TOOL_TOKEN" \
  -d '{"reason":"smoke test"}'
# → {"transfer_to":"+1...","label":"Care team","reason":"smoke test"}
```
