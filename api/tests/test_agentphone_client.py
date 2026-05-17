"""AgentPhone client tests — fallback mode + extraction/normalization helpers."""

from __future__ import annotations

import pytest

from app.clients.agentphone import (
    AgentPhoneClient,
    _extract_call_id,
    _normalize_call_status,
)


@pytest.fixture
def client() -> AgentPhoneClient:
    return AgentPhoneClient()


async def test_place_call_in_fallback_returns_sim_id(client: AgentPhoneClient) -> None:
    result = await client.place_call("+15555550148", variables={"patient_id": "pt-0001"})
    assert result["status"] == "calling"
    assert result["simulated"] is True
    assert result["id"].startswith("sim-")


async def test_end_call_in_fallback_marks_ended(client: AgentPhoneClient) -> None:
    placed = await client.place_call("+15555550148")
    cid = placed["id"]
    ended = await client.end_call(cid)
    assert ended["status"] == "ended"
    state = await client.get_call(cid)
    assert state["status"] == "ended"


async def test_get_call_unknown_session(client: AgentPhoneClient) -> None:
    state = await client.get_call("sim-nonexistent")
    assert state["status"] == "unknown"


async def test_send_sms_in_fallback(client: AgentPhoneClient) -> None:
    result = await client.send_sms("+15555550148", "Hello from clinic")
    assert result["status"] == "sent"
    assert result["channel"] == "sms"
    assert result["simulated"] is True


async def test_get_transcript_in_fallback(client: AgentPhoneClient) -> None:
    placed = await client.place_call("+15555550148")
    result = await client.get_transcript(placed["id"])
    assert result["simulated"] is True
    assert result["transcript"] == []


def test_extract_call_id_prefers_id() -> None:
    assert _extract_call_id({"id": "abc", "callId": "xyz"}) == "abc"


def test_extract_call_id_falls_back_to_callId() -> None:
    assert _extract_call_id({"callId": "xyz"}) == "xyz"


def test_extract_call_id_falls_back_to_snake_case() -> None:
    assert _extract_call_id({"call_id": "snake"}) == "snake"


def test_extract_call_id_missing() -> None:
    assert _extract_call_id({"unrelated": "field"}) is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("queued", "calling"),
        ("ringing", "calling"),
        ("initiated", "calling"),
        ("Calling", "calling"),  # case-insensitive
        ("in-progress", "in_progress"),
        ("in_progress", "in_progress"),
        ("answered", "in_progress"),
        ("active", "in_progress"),
        ("completed", "ended"),
        ("ended", "ended"),
        ("no-answer", "ended"),
        ("cancelled", "ended"),
        ("canceled", "ended"),
        ("failed", "failed"),
    ],
)
def test_normalize_call_status_known(raw: str, expected: str) -> None:
    assert _normalize_call_status(raw) == expected


def test_normalize_call_status_unknown_passes_through() -> None:
    assert _normalize_call_status("custom-state") == "custom-state"


def test_normalize_call_status_none_defaults_calling() -> None:
    assert _normalize_call_status(None) == "calling"


def test_normalize_call_status_empty_defaults_calling() -> None:
    assert _normalize_call_status("") == "calling"
