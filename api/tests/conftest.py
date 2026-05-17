"""Shared pytest fixtures.

Every test runs with the clients forced into fallback (in-memory) mode so we
never hit Supermemory or AgentPhone over the network. We override demo_mode
via env vars BEFORE app/config.py's get_settings() is first called.
"""

from __future__ import annotations

import os

import pytest

# Force fallback BEFORE any app module imports Settings.
os.environ["DEMO_MODE"] = "fallback"
os.environ.pop("SUPERMEMORY_API_KEY", None)
os.environ.pop("AGENTPHONE_API_KEY", None)
os.environ.pop("AGENTPHONE_AGENT_ID", None)


@pytest.fixture(autouse=True)
def reset_fallback_stores() -> None:
    """Clear the in-memory stores between tests so they stay isolated."""
    from app.clients import agentphone, supermemory

    supermemory._FALLBACK_STORE.clear()
    agentphone._SIMULATED_CALLS.clear()
