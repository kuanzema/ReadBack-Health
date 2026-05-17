# Architecture

```text
Patient call
   |
   v
apps/call-agent
   | emits CallSession / TranscriptTurn / EscalationEvent / FollowUpRequest
   v
Event stream by call_id
   |                         \
   v                          v
apps/dashboard            apps/followup-service
   | operator actions          | emits FollowUpResult / PaymentQuote
   v                          /
apps/management-api <---------
   |
   v
Supabase/Postgres
```

Start with the contracts in `packages/contracts`, then build each app against those schemas.
