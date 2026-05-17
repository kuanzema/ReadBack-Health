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
    google_api_key: str | None = None
    google_gemini_model: str = "gemini-2.5-flash"
    google_gemini_translation_model: str = "gemini-2.5-flash"

    # Vapi — multilingual existing-patient call line. The phone number's
    # serverUrl in the Vapi dashboard must point at /vapi/server on this
    # backend (via ngrok in dev). custom_llm_url is what Vapi calls on each
    # turn -- it's the *public* URL of our /vapi/llm/chat/completions
    # endpoint, returned inside the assistant-request response so Vapi knows
    # where to send chat-completion requests during the call.
    vapi_api_key: str | None = None
    vapi_phone_number_id: str | None = None
    vapi_public_base_url: str | None = None  # e.g. https://abc.ngrok-free.app
    vapi_voice_id: str = "21m00Tcm4TlvDq8ikWAM"  # ElevenLabs Rachel; swap freely
    vapi_voice_model: str = "eleven_multilingual_v2"
    vapi_transcriber_provider: str = "deepgram"
    vapi_transcriber_model: str = "nova-2"
    vapi_transcriber_language: str = "multi"  # multilingual auto-detect
    # Transfer destinations. Our custom-LLM endpoint classifies each
    # caller turn and emits a transferCall tool_call to the matching
    # number; Vapi performs a SIP transfer. Unset numbers are simply
    # skipped (no destination registered, no routing).
    vapi_nurse_number: str | None = None     # clinical / urgent / "human"
    vapi_billing_number: str | None = None   # invoices / payments / insurance


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
