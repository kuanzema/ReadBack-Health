# CareOps API

FastAPI backend for the Patient Call Workbench.

## Run

```bash
uv sync
cp ../.env.example .env
uv run uvicorn app.main:app --reload --port 8000
```

Hits http://localhost:8000/health to verify.

## Layout

```
app/
├── main.py              FastAPI entry, CORS, routers
├── config.py            Pydantic settings (reads .env)
├── routers/             HTTP endpoints
│   ├── call_tasks.py    GET /api/call-tasks
│   ├── patients.py      GET /api/patients/{id}/workbench-context
│   ├── calls.py         POST /api/calls/start
│   ├── appointments.py  POST /api/appointments/book
│   ├── followups.py     POST /api/followups/send
│   └── memory.py        GET /api/memory/{patientId}, POST /api/memory/save
├── clients/             Sponsor service clients
│   ├── supabase.py      Supabase singleton
│   └── supermemory.py   Supermemory wrapper with live + fallback modes
└── models/              Pydantic schemas (per-router for now)
```

## Demo modes

Set `DEMO_MODE` in `.env`:

- `live` — all sponsor APIs hit the network
- `hybrid` — live where credentials exist, fallback otherwise (default)
- `fallback` — in-memory only, no network

The Supermemory client implements all three. See `app/clients/supermemory.py`.
