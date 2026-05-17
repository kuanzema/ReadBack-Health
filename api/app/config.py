from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env", ".env.local", "../.env.local"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    demo_mode: Literal["live", "hybrid", "fallback"] = "hybrid"
    cors_origins: list[str] = ["http://localhost:3000"]

    # Supabase
    supabase_url: str | None = None
    supabase_service_role_key: str | None = None

    # OpenAI
    openai_api_key: str | None = None
    openai_realtime_model: str = "gpt-4o-realtime-preview"

    # LiveKit
    livekit_url: str | None = None
    livekit_api_key: str | None = None
    livekit_api_secret: str | None = None

    # AgentPhone — agent_id and from_number_id come from the one-time agent
    # provisioning step (see api/app/clients/agentphone.py docstring)
    agentphone_api_key: str | None = None
    agentphone_agent_id: str | None = None
    agentphone_from_number_id: str | None = None
    agentphone_from_number: str | None = None  # human-readable, optional
    # Multi-agent routing: the greeter receives every inbound call and
    # decides on first utterance whether to hand off. transferNumber on the
    # greeter agent (set at agent creation in AgentPhone) MUST point at the
    # Mandarin agent's phone number for the transfer to actually land there.
    agentphone_greeter_agent_id: str | None = None
    agentphone_mandarin_agent_id: str | None = None

    # AgentMail
    agentmail_api_key: str | None = None
    agentmail_from_address: str | None = None

    # Supermemory
    supermemory_api_key: str | None = None
    supermemory_base_url: str = "https://api.supermemory.ai"

    # Moss
    moss_api_key: str | None = None
    moss_base_url: str | None = None

    # Google Gemini
    # NOTE the two distinct model slots below:
    #   google_gemini_model            - text chat (used by the deprecated
    #                                    per-turn Gemini translation code,
    #                                    kept until that path is removed)
    #   google_gemini_translation_model- same (deprecated)
    #   google_live_model              - the native-audio Live model that
    #                                    Vapi uses inside /vapi/server for
    #                                    the actual call leg. THIS is the
    #                                    one to swap when upgrading to a
    #                                    newer Live preview.
    # google_live_voice picks the Google native voice name. Options as of
    # 2026-05: Puck, Charon, Kore, Aoede, Fenrir, Leda, Orus, Zephyr.
    google_api_key: str | None = None
    google_gemini_model: str = "gemini-2.5-flash"
    google_gemini_translation_model: str = "gemini-2.5-flash"
    google_live_model: str = "gemini-2.5-flash-native-audio-preview-12-2025"
    google_live_voice: str = "Puck"

    # Vapi — multilingual existing-patient call line. The phone number's
    # serverUrl in the Vapi dashboard must point at /vapi/server on this
    # backend (via ngrok in dev). custom_llm_url is what Vapi calls on each
    # turn -- it's the *public* URL of our /vapi/llm/chat/completions
    # endpoint, returned inside the assistant-request response so Vapi knows
    # where to send chat-completion requests during the call.
    vapi_api_key: str | None = None
    vapi_phone_number_id: str | None = None
    vapi_public_base_url: str | None = None  # e.g. https://abc.ngrok-free.app
    # ElevenLabs Rachel — the original committed default. Trained on
    # multilingual audio, so combined with eleven_multilingual_v2 the
    # greeting "您好" and Mandarin replies render as actual Mandarin
    # phonemes (not romanized English).
    #
    # AVOID the Chantal voice id (vAfuZdldSpxthmIQYOBC) here — that's
    # an English-only clone in .env CHANTAL_VOICE_ID, and using it
    # makes 您好 come out as "Ninhao" (see call 019e3734, 2026-05-17).
    # Override with VAPI_VOICE_ID env var if a better Mandarin-trained
    # voice gets tested.
    vapi_voice_id: str = "21m00Tcm4TlvDq8ikWAM"
    vapi_voice_model: str = "eleven_multilingual_v2"
    # Cartesia fallback so the call doesn't drop if ElevenLabs is degraded.
    vapi_voice_fallback_provider: str = "cartesia"
    vapi_voice_fallback_voice_id: str = "57dcab65-68ac-45a6-8480-6c4c52ec1cd1"
    vapi_voice_fallback_model: str = "sonic-3.5"
    vapi_transcriber_provider: str = "deepgram"
    vapi_transcriber_model: str = "nova-2"
    vapi_transcriber_language: str = "multi"  # multilingual auto-detect
    # Transfer destinations. Our custom-LLM endpoint classifies each
    # caller turn and emits a transferCall tool_call to the matching
    # number; Vapi performs a SIP transfer. Unset numbers are simply
    # skipped (no destination registered, no routing).
    vapi_nurse_number: str | None = None     # clinical / urgent / "human"
    vapi_billing_number: str | None = None   # invoices / payments / insurance
    # Registration line: when identify_patient fails (caller isn't in the
    # patient DB), the agent routes here. Should point at the AgentPhone
    # English-only new-patient intake line. If unset, the agent gracefully
    # declines and takes a callback message instead of transferring.
    vapi_registration_number: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
