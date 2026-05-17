"""Backfill script helper tests (no network)."""

from __future__ import annotations

import sys
from pathlib import Path

# Add scripts/ to path so we can import the backfill module
SCRIPTS = Path(__file__).resolve().parent.parent / "scripts"
sys.path.insert(0, str(SCRIPTS))

import backfill_supermemory as bf  # noqa: E402


def _patient_fixture() -> dict:
    return {
        "id": "pt-0001",
        "demographics": {"firstName": "Harold", "lastName": "Whitman"},
        "chartNote": "78-year-old with HFrEF and T2DM. Stable.",
        "callTranscripts": [
            {
                "id": "call-0001-01",
                "date": "2026-05-10",
                "type": "Nurse triage line",
                "durationMinutes": 7,
                "dialogue": [
                    {"speaker": "Linda Vasquez, RN", "text": "Hello, this is Linda."},
                    {"speaker": "Harold Whitman", "text": "I'm worried about my weight."},
                    {"speaker": "Linda Vasquez, RN", "text": "Track daily weights please."},
                ],
            }
        ],
    }


def test_chart_memory_shape() -> None:
    patient = _patient_fixture()
    mem = bf.chart_memory(patient)
    assert mem["backfillKey"] == "chart:pt-0001"
    assert "Harold Whitman" in mem["content"]
    assert "HFrEF and T2DM" in mem["content"]
    assert mem["metadata"]["source"] == "chart_note"
    assert mem["metadata"]["backfillKey"] == "chart:pt-0001"
    assert mem["metadata"]["patientId"] == "pt-0001"


def test_deterministic_call_summary_includes_metadata_and_dialogue() -> None:
    patient = _patient_fixture()
    call = patient["callTranscripts"][0]
    summary = bf.deterministic_call_summary(patient, call)
    assert "Nurse triage line" in summary
    assert "2026-05-10" in summary
    assert "7 min" in summary
    assert "worried about my weight" in summary
    assert "Track daily weights" in summary


def test_deterministic_call_summary_no_dialogue() -> None:
    patient = _patient_fixture()
    call = {
        "id": "call-empty",
        "date": "2026-01-01",
        "type": "Empty call",
        "durationMinutes": 1,
        "dialogue": [],
    }
    summary = bf.deterministic_call_summary(patient, call)
    assert "Empty call" in summary
    assert "2026-01-01" in summary
    # No "Patient:" or "Closing guidance:" since there's no dialogue
    assert "Patient:" not in summary
    assert "Closing guidance:" not in summary


def test_call_memory_metadata() -> None:
    patient = _patient_fixture()
    call = patient["callTranscripts"][0]
    summary = "summary text"
    mem = bf.call_memory(patient, call, summary)
    assert mem["backfillKey"] == "call:call-0001-01"
    assert mem["content"] == summary
    assert mem["metadata"]["source"] == "call_transcript"
    assert mem["metadata"]["callId"] == "call-0001-01"
    assert mem["metadata"]["callDate"] == "2026-05-10"
    assert mem["metadata"]["callType"] == "Nurse triage line"
    assert mem["metadata"]["patientId"] == "pt-0001"


def test_truncate_respects_limit() -> None:
    short = bf.truncate("hello", 10)
    assert short == "hello"
    truncated = bf.truncate("a" * 200, 50)
    assert len(truncated) == 50
    assert truncated.endswith("…")


def test_truncate_strips_whitespace() -> None:
    assert bf.truncate("   padded   ", 50) == "padded"
