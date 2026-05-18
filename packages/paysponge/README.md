# @readback/paysponge

Typed PaySponge merchant SDK used by `apps/dashboard` to create copay payment links and verify webhook events.

## Env

- `PAYSPONGE_API_KEY` (required) — `sponge_live_…` from the merchant dashboard.
- `PAYSPONGE_API_BASE_URL` (optional, default `https://gateway.paysponge.com`).
- `PAYSPONGE_WEBHOOK_SECRET` (required for webhook routes).

## Endpoint paths

This package targets the PaySponge merchant REST surface. The default paths
(`POST /api/v1/payment-links`, `GET /api/v1/payment-links/:id`,
`GET /api/v1/events`) are based on the gateway's public conventions. If
they differ in your account, override `PAYSPONGE_API_BASE_URL` to point at
the right host/prefix — or edit `ENDPOINTS` in `src/client.ts`.

For dev verification without REST, the same `sponge_live_` key drives the
Sponge MCP tools (`create_payment_link`, `list_payment_events`, …) — use
those to confirm the wallet is alive and to mint demo links by hand.
