# LiveKit Agents worker — ReadBack-Health multilingual call line

Side-by-side alternative to the Vapi pipeline (`api/app/routers/vapi_webhook.py`).
Two agents inside one LiveKit `AgentSession`:

- **IntakeAgent** — conversational front desk; identifies patient, schedules,
  routes to nurse/billing. Five portable tools + two transfer tools.
- **InterpreterAgent** — pure bilingual interpreter; takes over once a human
  joins the room via SIP.

The Vapi path stays as the production fallback. Nothing in
`api/app/routers/vapi_webhook.py` was modified.

## Infra steps (Alison must do these herself)

### 1. Create a LiveKit Cloud project

- Go to <https://cloud.livekit.io> and sign in.
- Create a project (region close to demo audience).
- Project Settings → Keys → grab `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
  `LIVEKIT_API_SECRET`.

### 2. Set up SIP

Docs: <https://docs.livekit.io/sip/>

You need two trunks plus an inbound dispatch rule:

- **Inbound trunk + dispatch rule** — accepts calls from your phone
  provider (Twilio, Telnyx, …) and routes them into a LiveKit room. The
  dispatch rule points new rooms at the agent worker name (the default
  worker name is fine for now).
- **Outbound trunk** — used by `transfer_to_nurse` /
  `transfer_to_billing` to dial the human into the room. Grab its trunk
  ID after creation; set it as `LIVEKIT_SIP_OUTBOUND_TRUNK_ID`.

### 3. Env vars

Add to `api/.env` (or wherever the FastAPI app reads from):

```
LIVEKIT_URL=wss://<your-project>.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
LIVEKIT_SIP_OUTBOUND_TRUNK_ID=ST_xxxxxxxxxxxx
OPENAI_API_KEY=sk-...

# Optional overrides — by default we reuse VAPI_NURSE_NUMBER /
# VAPI_BILLING_NUMBER (same physical destinations) from existing config.
NURSE_NUMBER=+16463258481
BILLING_NUMBER=+1...
```

The `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` slots already
exist in `api/app/config.py`. The SIP trunk + nurse/billing numbers are
read via `os.environ` for now — promote them into `Settings` once the
shape stabilises.

### 4. Repoint the demo phone number

Today the multilingual number (+1 802 638 0427) routes to Vapi. To test
the LiveKit pipeline:

- In your SIP provider's dashboard, change the destination for that
  number from Vapi's SIP URI to the LiveKit inbound trunk SIP URI
  (LiveKit dashboard → SIP → your inbound trunk → "How to dial in").
- Flip back to Vapi if anything breaks during the demo — both paths
  coexist; only the phone-number routing decides which one runs.

## Run the worker

```
cd api
uv run python -m app.livekit_agent.agent dev
```

`dev` hot-reloads and prints turn-by-turn debug; use `start` for prod.

## Known gotchas

- **Self-echo**: the OpenAI Realtime model handles its own audio publish.
  We do NOT subscribe to the agent's own track. If the InterpreterAgent
  ever starts translating its own translations during testing, that's
  what to investigate first — the LiveKit Agents SDK should filter own-
  track by default, but verify with a multi-language smoke test before
  the demo.
- **Pre-transfer Supermemory save** uses the same `SupermemoryClient.save`
  surface as the Vapi path. The first positional/kwarg is `patient_id`
  (not `container_id`) — the client builds `patient:<id>` containerTag
  internally.
- **Greeting**: we call `session.say(FIRST_MESSAGE)` to deliver the
  trilingual opener. If your installed `livekit-agents` version doesn't
  expose `session.say`, the system prompt has the agent open the call
  itself on first user audio.
- **InterpreterAgent context**: we pass `chat_ctx=self.chat_ctx.copy()`
  from IntakeAgent into InterpreterAgent so it has prior conversation
  context. If the installed SDK rejects the kwarg, we fall back to
  instructions-only — the session-level history is still there.
