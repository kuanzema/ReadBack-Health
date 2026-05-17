# Setup Guide: Inbound Crowd-Intake Demo

**Version:** 0.1
**Date:** 2026-05-17
**Audience:** Teammates (and their Claudes) who need to get the inbound demo running on their machine.

This guide explains how to configure the **three new env vars** that wire up the crowd-interactive inbound call flow:

```
AGENTPHONE_TRANSFER_TO_NUMBER=+1XXXXXXXXXX
AGENTPHONE_TRANSFER_TO_LABEL=Care team
READBACK_TOOL_TOKEN=<long random string>
```

Once these are in `.env.local` and the four `/api/voice/*` tools are registered in the AgentPhone console, the audience can dial `AGENTPHONE_FROM_NUMBER` and watch new patients drop into the dashboard queue in real time. See [docs/inbound-demo.md](../inbound-demo.md) for the operator/demo-day flow; this doc covers **setup only**.

---

## Context (why each var exists)

| Var | What it does | Used by |
|---|---|---|
| `AGENTPHONE_TRANSFER_TO_NUMBER` | E.164 phone number to hand calls off to when the AI agent (Aria) needs a human — clinical questions, billing, "talk to a person," angry caller, or any tool error. | [apps/dashboard/app/api/voice/transfer-call/route.ts](../../apps/dashboard/app/api/voice/transfer-call/route.ts) |
| `AGENTPHONE_TRANSFER_TO_LABEL` | Human-readable label for the destination, said aloud by Aria (e.g. "transferring you to the care team"). | Same route |
| `READBACK_TOOL_TOKEN` | Shared bearer token. AgentPhone sends it as `x-readback-tool-token` on every call to our 4 voice tool routes. Without it, anyone on the public internet could create patients and book appointments. | [apps/dashboard/lib/voice-auth.ts](../../apps/dashboard/lib/voice-auth.ts) — guards `/api/voice/*` |

If `READBACK_TOOL_TOKEN` is **unset**, the routes log a warning and accept any caller — fine for local dev, **not safe** when the dashboard is exposed publicly (ngrok / Vercel / fly.io).

If `AGENTPHONE_TRANSFER_TO_NUMBER` is **unset**, `transfer_call` returns HTTP 503 `transfer_not_configured` and the agent will be unable to escalate.

---

## Step-by-step setup

### 1. Pick the transfer destination

Decide whose phone or AgentPhone number will receive escalated calls. Options:

- **Teammate's personal cell.** Simplest. They answer when Aria hands off.
- **A second AgentPhone number** owned by a teammate, running its own agent (e.g. a "care team" agent).
- **A Google Voice / Twilio number that goes to voicemail.** Acceptable fallback for demo if no human is available.

Whatever you pick, **note the E.164 form**: must start with `+`, country code, and digits with no separators. Examples:
- ✅ `+14155552671`
- ❌ `(415) 555-2671`
- ❌ `4155552671`
- ❌ `+1 (415) 555-2671`

If you're unsure how to format yours, ask Claude: "Convert this phone number to E.164: ...".

### 2. Generate a strong `READBACK_TOOL_TOKEN`

Run one of these in a terminal — any will do, just paste the output into `.env.local`:

```bash
# macOS / Linux — preferred
openssl rand -hex 32

# Node
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Python
python3 -c "import secrets; print(secrets.token_hex(32))"

# uuidgen fallback (lower entropy but still fine for a demo)
uuidgen | tr -d -
```

You want a single line of ~64 hex characters. Keep it secret — don't paste it into Slack, GitHub, or screenshots. If it leaks, regenerate and update both `.env.local` AND the AgentPhone tool headers.

**Critical:** every teammate running the dashboard must use the **same token** as the one registered in the AgentPhone console. If they differ, AgentPhone's tool calls return 401 and Aria fails silently mid-conversation.

### 3. Update `.env.local`

Open `.env.local` at the repo root (`/Users/<you>/dev/.../ReadBack-Health/.env.local`). Find the AgentPhone block — there will already be entries for `AGENTPHONE_API_KEY`, `AGENTPHONE_AGENT_ID`, etc. Add the three new lines below them:

```bash
# Crowd-intake demo: where Aria hands off live audio when she needs a human.
AGENTPHONE_TRANSFER_TO_NUMBER=+14155552671   # ← replace with your real E.164 number
AGENTPHONE_TRANSFER_TO_LABEL=Care team

# Shared bearer token for AgentPhone -> /api/voice/* tool calls. Keep secret.
READBACK_TOOL_TOKEN=PASTE_OUTPUT_OF_openssl_rand_-hex_32_HERE
```

Save. **Restart the dashboard dev server** — Next.js does not hot-reload env vars:

```bash
# Kill whatever's running on port 57042 (or wherever your dashboard runs)
pnpm -F @readback/dashboard dev
```

### 4. Register the four tools in the AgentPhone console

The dashboard hosts the brains; AgentPhone is configured to call out to it for every patient lookup, intake, scheduling, and transfer. You need to register four tools **once** per agent, in the AgentPhone web console.

**Where:** AgentPhone console → your agent (id from `AGENTPHONE_AGENT_ID` in `.env.local`) → Tools.

**Public URL:** Whatever URL your dashboard is reachable at from the public internet. Options:
- `ngrok http 57042` → use the `https://<random>.ngrok.app` URL.
- Vercel preview deploy URL.
- fly.io / Railway / Render hostname.

Replace `<DASHBOARD_PUBLIC_URL>` below accordingly.

For each tool, set:
- **HTTP method:** `POST`
- **Request header:** `x-readback-tool-token: <value of READBACK_TOOL_TOKEN>`
- **Content-Type:** `application/json`

| Tool name | URL | When agent calls it |
|---|---|---|
| `lookup_patient` | `<DASHBOARD_PUBLIC_URL>/api/voice/lookup-patient` | Right after caller says their name. |
| `create_patient` | `<DASHBOARD_PUBLIC_URL>/api/voice/create-patient` | After `lookup_patient` returns `match:false`. |
| `schedule_appointment` | `<DASHBOARD_PUBLIC_URL>/api/voice/schedule-appointment` | Both for listing slots and booking. |
| `transfer_call` | `<DASHBOARD_PUBLIC_URL>/api/voice/transfer-call` | On clinical Qs / human handoff / errors. |

The tool **schemas** (argument names + types) are pre-written for you in [apps/call-agent/src/system-prompt.ts](../../apps/call-agent/src/system-prompt.ts) — see the `TOOL_SCHEMAS` export. Copy each entry's `parameters` JSON Schema into the matching tool definition in AgentPhone.

### 5. Paste Aria's system prompt

Same file: [apps/call-agent/src/system-prompt.ts](../../apps/call-agent/src/system-prompt.ts). Copy the value of `INBOUND_SCRIPT_PROMPT` (the long template string) and paste it into your AgentPhone agent's **System Prompt** field.

If you edit the prompt later, you must paste again — there's no auto-sync between the repo and AgentPhone. The repo is the source of truth for prompt history.

### 6. Wire the transfer action

AgentPhone exposes call transfer as either (a) a tool that returns a number for AgentPhone to dial, or (b) a built-in transfer action you configure on the agent. Our `transfer_call` route returns:

```json
{ "transfer_to": "+14155552671", "label": "Care team", "reason": "clinical question" }
```

Whichever AgentPhone surface you use, point it at `transfer_to` from this response. Check the AgentPhone docs at `docs.agentphone.ai/api-reference` for the exact field name your agent expects (it may differ by agent version).

### 7. Verify

From a terminal with `READBACK_TOOL_TOKEN` exported, run all four smoke tests:

```bash
export DASH=http://localhost:57042   # or your public URL
export TOK="$READBACK_TOOL_TOKEN"

# 1. lookup hit
curl -sS -X POST "$DASH/api/voice/lookup-patient" \
  -H "content-type: application/json" \
  -H "x-readback-tool-token: $TOK" \
  -d '{"first_name":"Harold","last_name":"Whitman"}'
# → {"match":true,"patient":{...}}

# 2. lookup miss
curl -sS -X POST "$DASH/api/voice/lookup-patient" \
  -H "content-type: application/json" \
  -H "x-readback-tool-token: $TOK" \
  -d '{"first_name":"Nope","last_name":"Nobody"}'
# → {"match":false}

# 3. create-patient (watch the dashboard — new row appears within ~1s)
curl -sS -X POST "$DASH/api/voice/create-patient" \
  -H "content-type: application/json" \
  -H "x-readback-tool-token: $TOK" \
  -d '{"first_name":"Setup","last_name":"Test","dob":"1990-01-01","reason":"verifying env wiring"}'
# → {"patient":{"id":"pt-9...","first_name":"Setup",...}}

# 4. transfer-call destination
curl -sS -X POST "$DASH/api/voice/transfer-call" \
  -H "content-type: application/json" \
  -H "x-readback-tool-token: $TOK" \
  -d '{"reason":"smoke test"}'
# → {"transfer_to":"+1...","label":"Care team","reason":"smoke test"}

# 5. wrong token → 401
curl -sS -o /dev/null -w "%{http_code}\n" -X POST "$DASH/api/voice/lookup-patient" \
  -H "content-type: application/json" \
  -H "x-readback-tool-token: wrong-token" \
  -d '{"first_name":"Harold","last_name":"Whitman"}'
# → 401
```

If all five behave as commented, the wiring is correct. If `#3` doesn't make a new row appear in the dashboard's left queue, see Troubleshooting below.

### 8. Live phone test

Dial `AGENTPHONE_FROM_NUMBER` (also in `.env.local`) from your cell. Aria should greet you. Give a fake name → confirm Aria collects DOB + reason, then say "actually, let me talk to a human" → confirm the call transfers to `AGENTPHONE_TRANSFER_TO_NUMBER` (have that phone ready).

After the call, run:

```bash
pnpm tsx scripts/reset-crowd-patients.ts
```

To wipe your test intake before the real demo.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Aria answers but every tool fails | Token mismatch between `.env.local` and AgentPhone console | Regenerate token, update both, restart dashboard |
| `transfer_call` returns `{"error":"transfer_not_configured"}` | `AGENTPHONE_TRANSFER_TO_NUMBER` empty or missing | Add it, restart dashboard |
| Tool calls succeed but new patients don't appear in left queue | Supabase Realtime not subscribed in browser | Check browser console for `Supabase browser env missing` — ensure `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set |
| Dashboard works locally but AgentPhone can't reach it | Tunnel/deploy URL not public | Verify the URL works from `curl` on another network; check ngrok/Vercel logs |
| 401 on every tool call from AgentPhone | Header name typo (`x-readback-tool-token` exact spelling, lowercase, hyphens) | Re-enter the header in AgentPhone, save |
| Transfer happens but Aria still talks while teammate is connected | AgentPhone "cold transfer" vs "warm transfer" config | Set transfer to cold/full-handoff in agent settings |

---

## Security notes (small, but real)

- **Don't commit `.env.local`.** It's in `.gitignore`. Double-check with `git status` before any commit.
- **Don't paste `READBACK_TOOL_TOKEN` into shared documents, Slack channels, or screenshots.** Treat it like a password.
- **Rotate the token** if a teammate leaves or if you suspect leakage: generate new, update `.env.local`, update AgentPhone console headers, restart dashboard.
- **The crowd intake routes have no rate limit beyond the token.** Anyone who knows the token can spam-create patients. The reset script ([scripts/reset-crowd-patients.ts](../../scripts/reset-crowd-patients.ts)) makes cleanup easy if it happens during the demo.
- **For the hackathon demo this is sufficient.** Don't ship this configuration to a real clinic without proper auth, rate limiting, RLS policies, and HIPAA controls.

---

## What to copy-paste to your teammate's Claude

If you're handing this off to a teammate's Claude session, the smallest useful message is:

> "Read `docs/prd/inbound_crowd_intake_setup.md`. Add `AGENTPHONE_TRANSFER_TO_NUMBER`, `AGENTPHONE_TRANSFER_TO_LABEL`, and `READBACK_TOOL_TOKEN` to my `.env.local` following section 3. Use [number] as the transfer destination. Generate a fresh token. Don't commit `.env.local`. Verify with the curl tests in section 7."

That's enough context for a fresh Claude to do the work without re-deriving the plan.
