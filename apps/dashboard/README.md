# Dashboard

Owner: Jonathan.

Operator workbench for the CareOps Patient Call Workbench demo. Owns active calls list, selected call detail, transcript display, patient context, follow-up status, escalation queue, and management actions UI.

Allowed paths:

- `apps/dashboard/**`
- `packages/contracts/**` only when changing shared payloads

## Stack

Next.js 16 (App Router) · React 19 · Tailwind 4 · ShadCN on `@base-ui/react` · TypeScript.

## Run

```bash
pnpm install                  # from repo root
pnpm --filter @readback/dashboard dev
# → http://localhost:3000
```

The dashboard reads patient fixtures from `../../data/patients.json` and talks to the FastAPI backend at `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:8000`). See `apps/dashboard/.env.local`.

## Tests

```bash
pnpm --filter @readback/dashboard test
```
