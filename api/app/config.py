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


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
