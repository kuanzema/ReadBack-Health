# Environment Variables

Copy `.env.example` to `.env.local` for local development. Do not commit real secrets.

## Required for the demo loop

- `OPENAI_API_KEY` powers OpenAI Realtime.
- `OPENAI_REALTIME_MODEL` defaults to `gpt-realtime-2`.
- `OPENAI_REALTIME_TRANSLATION_MODEL` is available if `gpt-realtime-translate` is faster for Chinese <-> English.
- `AGENTPHONE_API_KEY`, `AGENTPHONE_AGENT_ID`, `AGENTPHONE_NUMBER_ID`, and `AGENTPHONE_PHONE_NUMBER` identify the patient phone leg.
- `AGENTMAIL_API_KEY` and `AGENTMAIL_INBOX_ID` identify the email sender.
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `DATABASE_URL` connect the app to Supabase/Postgres.
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are the browser-safe Supabase values for the dashboard.
- `SUPERMEMORY_API_KEY` and `SUPERMEMORY_CONTAINER_TAG` store lightweight context such as summaries, preferences, language history, and frustration notes.

## Optional sponsor coverage

- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `STRIPE_PRICE_ID_COPAY` are P2 only.
- `MOSS_PROJECT_ID`, `MOSS_PROJECT_KEY`, and `MOSS_INDEX_NAME` are only for retrieval over docs or clinic policy.
- `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_URL` are only for audio routing if AgentPhone/OpenAI requires a media room.
- `BROWSER_USE_API_KEY` and `PLAYWRIGHT_BASE_URL` are only for scheduler automation or E2E verification.

## Python

Python is allowed for scripts only. If needed:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r scripts/python/requirements.txt
```

Keep Python out of the critical demo path unless TypeScript blocks the team.
