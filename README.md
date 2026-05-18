# ReadBack-Health — CareOps Patient Call Workbench

> Hackathon prototype — AI-assisted workbench for clinic staff working through patient call lists. Bilingual call agent, live transcript, Supermemory recall, and SMS/email follow-up. **Demo data only, no real PHI.**

See [hackathon.md](hackathon.md) for the team agreement and stack policy, and [docs/prd/careops_patient_call_workbench_prd.md](docs/prd/careops_patient_call_workbench_prd.md) for the full PRD.

## Repo layout

```
.
├── apps/
│   ├── dashboard/         Next.js 16 workbench UI (live)
│   ├── call-agent/        TS Node service stub — owner Alison
│   ├── management-api/    TS Node service stub — owner Jonathan
│   └── followup-service/  TS Node service stub — owner Kuanze
├── packages/
│   ├── contracts/         Shared TS types + Zod schemas (stub)
│   ├── domain/            Pure business rules (stub)
│   ├── config/            Env parsing (stub)
│   └── fixtures/          Fake patients / scenarios (stub)
├── api/                   FastAPI backend (hackathon demo; see Python note in hackathon.md)
├── data/                  Synthetic patient fixtures (10 records)
├── docs/                  PRD, architecture, demo script, escalation rules
└── .beads/                Issue tracker (beads-rust) — JSONL source of truth
```

## Stack

- **Frontend:** Next.js 16 (App Router), TypeScript, Tailwind 4, ShadCN on `@base-ui/react`
- **Backend (hackathon):** FastAPI, Supermemory v3, Supabase (Postgres)
- **Voice/Realtime:** OpenAI Realtime (`gpt-realtime-2`), LiveKit (optional)
- **Telephony/Email:** AgentPhone, AgentMail
- **Memory / Retrieval:** Supermemory, Moss (optional)
- **Payments:** Stripe (P2, copay only)

## Getting started

### Prereqs

- Node 20+ and `pnpm@10`
- Python 3.11+ and `uv`
- A Supabase project (free tier is fine)
- API keys for the sponsor services — see [.env.example](.env.example)

### Install + run

```bash
# from repo root
pnpm install                          # installs all workspace deps
cp .env.example .env.local             # fill in keys; gitignored
```

### Dashboard

```bash
pnpm --filter @readback/dashboard dev
# → http://localhost:3000
```

### API

```bash
cd api
uv sync
uv run uvicorn app.main:app --reload --port 8000
# → http://localhost:8000/health
```

### Public tunnel for AgentPhone webhooks

When a caller dials the demo line, AgentPhone posts `agent.call_ended` events to `/api/voice/agentphone-webhook` on the dashboard. The dashboard runs on localhost, so AgentPhone needs a public HTTPS URL pointing at your machine. We use a [cloudflared quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/).

**1. Install + start the tunnel** (against whichever port your dashboard is on — `65034` in this worktree, `3000` by default):

```bash
brew install cloudflared                                # one-time
cloudflared tunnel --url http://localhost:65034         # keep this terminal open
```

cloudflared prints a `https://<random>.trycloudflare.com` URL once it's live.

**2. Wire the URL into [.env.local](.env.local):**

```env
AGENTPHONE_TOOL_BASE_URL=https://<your-tunnel>.trycloudflare.com
AGENTPHONE_WEBHOOK_URL=https://<your-tunnel>.trycloudflare.com/api/voice/agentphone-webhook
```

Restart the dashboard so it picks up the new env.

**3. Register the webhook with AgentPhone** (gives back the HMAC secret AgentPhone signs each delivery with):

```bash
curl -X POST \
  -H "Authorization: Bearer $AGENTPHONE_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"$AGENTPHONE_WEBHOOK_URL\"}" \
  "https://api.agentphone.ai/v1/agents/$AGENTPHONE_AGENT_ID/webhook"
# → {"id":"cmp…","url":"…","secret":"whsec_…","status":"active",...}
```

Copy the `secret` into [.env.local](.env.local) as `AGENTPHONE_WEBHOOK_SECRET=whsec_…` and restart the dashboard once more so signature verification can pass.

**4. Sync the prompt + appointment slots to the live agent** (re-pulls slots from Supabase, substitutes them into the prompt, re-pins `voiceMode: hosted`, and PATCHes the AgentPhone agent):

```bash
pnpm tsx scripts/sync-agentphone.ts
```

**5. Verify** end-to-end with AgentPhone's built-in test fire:

```bash
curl -X POST -H "Authorization: Bearer $AGENTPHONE_API_KEY" \
  "https://api.agentphone.ai/v1/agents/$AGENTPHONE_AGENT_ID/webhook/test"
# → {"success":true,"httpStatus":200,"errorMessage":null}
```

**Gotchas:**

- The `*.trycloudflare.com` URL is **ephemeral** — it dies when cloudflared exits, and you'll get a *different* URL on every restart. After any restart you must `DELETE /v1/agents/{id}/webhook`, re-`POST` it with the new URL, copy the new secret into `.env.local`, restart the dashboard, and resync.
- If port `443` on your machine is already taken by another tunnel (e.g. Tailscale Funnel), cloudflared still works because it dials *outbound* to Cloudflare's edge — no inbound port needed locally.
- Registering a webhook silently flips the AgentPhone agent's `voiceMode` from `hosted` → `webhook`, which makes Aria mute mid-call. The sync script (step 4) re-pins `voiceMode: "hosted"` on every run as a guard.
- For a stable URL across restarts, upgrade to a [named cloudflared tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/named-tunnel/) with a DNS route on a domain you own.

## Working on this project

We use [`br`](https://github.com/yourorg/beads-rust) for issue tracking. The DB lives in `.beads/`.

```bash
br ready          # see what's actionable
br show <id>      # read requirements
br update <id> --status in_progress
br close <id> --reason "..."
br sync --flush-only
git add .beads/ && git commit -m "sync beads"
```

## Team

- **Alison — Call Agent:** OpenAI Realtime, AgentPhone, translation, call orchestration
- **Kuanze — Follow-up + Payments:** AgentMail, AgentPhone SMS, Stripe (P2)
- **Jonathan — Dashboard + Management:** Next.js workbench, transcript, management API

## Data policy

All patient data is synthetic. No real PHI. The app must never claim HIPAA compliance or provide medical advice during the demo.
