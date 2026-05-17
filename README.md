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
