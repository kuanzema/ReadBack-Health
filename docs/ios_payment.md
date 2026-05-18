# iOS + PaySponge payment gateway

Patient-facing iOS app and the PaySponge payment gateway behind it. v1 surfaces
copay charges from the existing `appointment_confirmed` follow-up flow on a
second device (the phone) without changing the SMS/email path.

## Goal

End-to-end loop, on day 1 of demo:

```
call-agent confirms appointment
        │
        ▼
dashboard /api/payments/quote
        │ (PaySponge create_payment_link)
        ▼
PaymentQuote { payment_url, provider_quote_id, … } persisted in-memory
        │                              │
        ▼                              ▼
followup-service                  iOS app
embeds payment_url in             shows appointment + "Pay copay"
SMS/email                         button → SFSafariViewController
        ▼
patient pays in USDC on Base/Solana/Tempo
        ▼
PaySponge → POST /api/paysponge/webhook (signed)
        ▼
dashboard.applyEvent flips status → "paid"
```

## Architecture

| Layer | Path | Purpose |
|---|---|---|
| Shared schemas | [packages/contracts/src/followup.ts](../packages/contracts/src/followup.ts) | `PaymentQuoteSchema` (extended), `PaymentEventSchema`, `PaymentQuoteCreateRequestSchema` |
| SDK | [packages/paysponge](../packages/paysponge) | Typed REST wrapper + webhook signature verify |
| Server | [apps/dashboard/lib/paysponge.ts](../apps/dashboard/lib/paysponge.ts) | Singleton client, `createCopayLink`, in-memory quote store, webhook event apply |
| Routes | `apps/dashboard/app/api/payments/quote/*`, `apps/dashboard/app/api/paysponge/webhook/route.ts` | `POST` to mint, `GET` to read, signed webhook receiver |
| Templates | [apps/followup-service/src/templates.ts](../apps/followup-service/src/templates.ts) | Optional `paymentUrl` injects a "Pay copay" line/CTA into SMS + email (en + zh-CN) |
| Service glue | [apps/followup-service/src/payment-link.ts](../apps/followup-service/src/payment-link.ts) | Fetcher that calls the dashboard `/api/payments/quote` route |
| iOS | [apps/ios](../apps/ios) | SwiftUI app + `ReadbackCore` package (models, networking, config) |

## Scope (v1)

In:
- Crypto-only USDC payment links via PaySponge (Solana, Base, Tempo).
- One copay link per appointment; idempotency via `metadata.appointment_id`.
- SMS + email + iOS surfaces, all consuming the same `payment_url`.
- Webhook updates quote status to `paid` / `failed` / `refunded` / `expired`.

Out (deferred):
- KYC and USD virtual bank accounts (PaySponge `bank_onboard`). The wallet
  exists on-chain via the `sponge_live_` key and accepts USDC immediately.
- Native Apple Pay via StoreKit — v1 opens the hosted PaySponge checkout in
  `SFSafariViewController`.
- Real patient auth in iOS — v1 uses a hardcoded patient id; the upgrade is
  magic-link from email.
- Refund / dispute UI; the webhook accepts `refunded` events but no UI exposes
  a refund button.
- Database persistence — quotes live in an in-memory `Map`. Survives one
  dashboard process. Move to Supabase once the demo is stable.

## Env

See [env.md](./env.md) for the full block. tl;dr: `PAYSPONGE_API_KEY` and
`PAYSPONGE_WEBHOOK_SECRET` in `.env.local`, `PAYSPONGE_API_BASE_URL` in
`.env.example` (default `https://gateway.paysponge.com`).

## Verification

| What | How | Result |
|---|---|---|
| Schemas compile | `pnpm --filter @readback/contracts check` | ✓ |
| SDK + webhook | `pnpm --filter @readback/paysponge test` | ✓ 8 / 8 |
| Follow-up integration | `pnpm --filter @readback/followup-service test` | ✓ 38 / 38 |
| Monorepo build | `pnpm -r --filter '!@readback/dashboard' build` | ✓ all packages incl. `apps/ios` (swift build) |
| Dashboard route validation | `curl -X POST :3000/api/payments/quote -d '{"patient_id":"","appointment_id":"a","copay_cents":2500}'` | ✓ 400 + zod issues |
| Dashboard route happy path | same with valid body | ⚠ SDK reaches PaySponge but the merchant REST path is still TBD — see open question below |
| iOS unit tests | `cd apps/ios && swift test` | ✓ 4 / 4 (ModelDecodingTests) |
| Wallet alive (out-of-band) | Sponge MCP `create_payment_link` $25 | ✓ Real link minted: `https://wallet.paysponge.com/pay/pl_d851vhr7fxng2wzhc` |

## Open questions

- **REST endpoint shapes**: `gateway.paysponge.com/dashboard/docs` is a Next.js
  SPA — no static OpenAPI exposed. The SDK targets `/api/v1/payment-links`,
  `/api/v1/payment-links/:id`, and `/api/v1/events` as best guesses, swappable
  via `PAYSPONGE_API_BASE_URL`. When the real spec lands, edit `ENDPOINTS` in
  [packages/paysponge/src/client.ts](../packages/paysponge/src/client.ts).
- **Webhook signature header**: assumed `x-paysponge-signature` with HMAC-SHA256
  hex (accepts both `sha256=…` and raw forms). Confirm with PaySponge.
- **iOS auth**: magic-link from email (open `readback://patient/<id>` from the
  follow-up email) vs. lightweight passcode. v1 sidesteps with a hardcoded
  patient id.
- **Apple Pay**: if PaySponge offers Apple Pay through StoreKit later, we could
  swap the `SFSafariViewController` for `PKPaymentAuthorizationController` in
  `PayCopayButton`.
- **KYC / USD rails**: defer until we have a real hospital deploy and need to
  off-ramp USDC to USD.

## Why not Stripe?

The `.env.example` Stripe stanza pre-dated PaySponge. It was P2 and unwired.
PaySponge gives us:
- One API key for crypto rails + (later) USD virtual accounts.
- Same key powers the existing Sponge MCP tools we use in dev.
- Lower friction for the hackathon demo (no Stripe Connect onboarding).

The Stripe vars are kept blank in `.env.example` for now; safe to delete once
the team is comfortable with PaySponge.
