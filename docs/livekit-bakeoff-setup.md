# LiveKit phone leg setup — bake-off contender #2

Goal: a third PSTN number that, when dialed, lands in a LiveKit room handled by
the `IntakeAgent` running on Fly.io. Side-by-side with Vapi (+1 802 638 0282) and
AgentPhone (+1 838 667 5711).

## Prereqs you already have

- LiveKit Cloud project `yc-fxgd3emp`. URL/key/secret in `.env`.
- OpenAI API key (Realtime model).
- Twilio account.
- AgentPhone $3 already spent on +1 838 667 5711.

## Prereqs to install

```powershell
# flyctl (Fly.io CLI)
iwr https://fly.io/install.ps1 -useb | iex
# then restart your PowerShell so $env:PATH picks up the new fly binary
```

Verify: `fly version`.

## Step 1 — LiveKit dashboard wiring (~10 min)

Docs: <https://docs.livekit.io/sip/>

1. **Project Settings → SIP → Trunks → New Inbound Trunk**
   - Name: `readback-inbound`
   - Allowed phone numbers: leave empty (accept any number you point at it)
   - Save → note the **SIP URI** (looks like `sip:xxxxxxx@sip.livekit.cloud`)

2. **SIP → Dispatch Rules → New Rule**
   - Type: Individual rule (one room per call)
   - Room prefix: `call-`
   - Trunks: select `readback-inbound`
   - Agent name: leave blank (worker accepts any dispatch by default)
   - Save

3. **SIP → Trunks → New Outbound Trunk** (for transfer-to-nurse / transfer-to-billing)
   - Name: `readback-outbound`
   - Address: `sip.twilio.com` (or whatever your SIP provider is)
   - Auth: Twilio SIP trunking creds
   - Save → note the **trunk ID** (`ST_xxxxxxxxxxxx`). This becomes `LIVEKIT_SIP_OUTBOUND_TRUNK_ID`.

## Step 2 — Twilio number (~5 min)

1. Twilio console → **Phone Numbers → Manage → Buy a Number** → US voice → ~$1.15/mo.
2. After purchase, click the number → **Voice Configuration**:
   - Configure with: `Webhook, TwiML Bin, etc.` → switch to **SIP URI**
   - SIP URI: paste the LiveKit inbound SIP URI from step 1.1
   - Save
3. Note the number — this is your bake-off LiveKit number.

## Step 3 — Fly.io worker deploy (~5 min)

From `api/`:

```powershell
# First time only
fly auth login
fly launch --config fly.livekit.toml --dockerfile Dockerfile.livekit --no-deploy --copy-config --name readback-health-livekit

# Push secrets (one shot — `fly secrets set` triggers an automatic redeploy if app exists)
$envFile = "..\.env"
$lines = Get-Content $envFile | Where-Object { $_ -match "^[A-Z]" -and $_ -notmatch "^#" }
$pairs = $lines | Where-Object {
  $_ -match "^(LIVEKIT_|OPENAI_|GOOGLE_API_KEY|NURSE_NUMBER|BILLING_NUMBER|TRIAGE_NUMBER|VAPI_NURSE_NUMBER|VAPI_BILLING_NUMBER|SUPERMEMORY_)"
}
fly secrets set --config fly.livekit.toml $pairs

# Also push the outbound trunk ID from step 1.3
fly secrets set LIVEKIT_SIP_OUTBOUND_TRUNK_ID=ST_xxxxxxxxxxxx --config fly.livekit.toml

# Deploy + force one always-running machine
fly deploy --config fly.livekit.toml --dockerfile Dockerfile.livekit
fly scale count 1 --config fly.livekit.toml
```

Verify the worker connected to LiveKit:

```powershell
fly logs --config fly.livekit.toml | Select-String -Pattern "registered worker|connecting to|connected"
```

You should see `registered worker` within ~5s of `fly logs` opening. If not,
check `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` made it into
secrets via `fly secrets list --config fly.livekit.toml`.

## Step 4 — Test the leg

Dial the Twilio number from your phone. Expected flow:

1. Twilio receives the call → forwards via SIP to LiveKit
2. LiveKit dispatch rule creates a room `call-<id>`, calls out to the worker
3. Worker spawns an `AgentSession` with `IntakeAgent`
4. `session.say(FIRST_MESSAGE)` plays the trilingual greeting
5. Agent listens, identifies, routes — same flow as the Vapi line

Total expected pickup-to-first-audio latency: ~800ms-2s (OpenAI Realtime is
fast; the bottleneck will be Twilio→LiveKit SIP setup, usually <1s).

## Comparing to the other two contenders

| Provider | Number | LLM | TTS | Pickup latency target | $/mo |
|---|---|---|---|---|---|
| Vapi | +1 802 638 0282 | Gemini Live (native audio) | (model produces audio) | <500ms | Vapi usage |
| LiveKit | (Twilio number from step 2) | OpenAI Realtime gpt-4o-realtime-preview | (model produces audio) | <1s | ~$3 Fly + ~$1.15 Twilio |
| AgentPhone | +1 838 667 5711 | webhook → Gemini-via-Cloud-Run | 11labs-Hailey | 2-4s (round-trip heavy) | $3 number |

## Known gotchas

- **`OPENAI_REALTIME_MODEL=gpt-4o-realtime-preview`** is the OLDER preview model. The
  newer GA model is `gpt-realtime`. If pickup latency is bad, try switching: `fly
  secrets set OPENAI_REALTIME_MODEL=gpt-realtime`.
- **Worker dies on deploy**: Fly's free shared-cpu-1x with 1GB RAM is fine for one
  call at a time. Multi-call demos need more. Bump `[[vm]] size` in
  `fly.livekit.toml`.
- **Transfer tools no-op**: if `LIVEKIT_SIP_OUTBOUND_TRUNK_ID` isn't set, the
  agent still swaps to InterpreterAgent on transfer but no actual SIP dial
  happens. Caller hears "Connecting you now." and then awkward silence. Set the
  trunk ID before showing transfers in the demo.
- **First call after a deploy is slow** (~5s) because the Silero VAD weights or
  OpenAI Realtime session need a warm-up. We pre-cache Silero in the Dockerfile;
  OpenAI Realtime warmup is unavoidable.
