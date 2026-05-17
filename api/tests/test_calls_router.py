"""Call session router HTTP contract tests via FastAPI TestClient."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers.calls import (
    _SESSIONS,
    _build_variables,
    _summarize_call,
)


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture(autouse=True)
def clear_sessions() -> None:
    _SESSIONS.clear()


def test_start_call_with_valid_patient(client: TestClient) -> None:
    r = client.post(
        "/api/calls/start",
        json={"patientId": "pt-0001", "taskId": "task-pt-0001"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["patientId"] == "pt-0001"
    assert body["taskId"] == "task-pt-0001"
    assert body["status"] == "calling"
    assert body["simulated"] is True
    assert body["id"].startswith("sess-")
    assert body["agentphoneCallId"].startswith("sim-")
    assert body["startedAt"] > 0
    assert body["endedAt"] is None


def test_start_call_with_unknown_patient_returns_404(client: TestClient) -> None:
    r = client.post("/api/calls/start", json={"patientId": "pt-does-not-exist"})
    assert r.status_code == 404
    assert "not found" in r.json()["detail"]


def test_start_call_optional_taskId(client: TestClient) -> None:
    r = client.post("/api/calls/start", json={"patientId": "pt-0001"})
    assert r.status_code == 200
    assert r.json()["taskId"] is None


def test_get_call_returns_current_state(client: TestClient) -> None:
    sid = client.post("/api/calls/start", json={"patientId": "pt-0001"}).json()["id"]
    r = client.get(f"/api/calls/{sid}")
    assert r.status_code == 200
    assert r.json()["status"] in ("calling", "in_progress")


def test_get_call_unknown_session_returns_404(client: TestClient) -> None:
    r = client.get("/api/calls/sess-nope")
    assert r.status_code == 404


def test_end_call_flips_status_to_ended(client: TestClient) -> None:
    sid = client.post("/api/calls/start", json={"patientId": "pt-0001"}).json()["id"]
    r = client.post(f"/api/calls/{sid}/end")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ended"
    assert body["endedAt"] is not None


def test_end_call_is_idempotent(client: TestClient) -> None:
    sid = client.post("/api/calls/start", json={"patientId": "pt-0001"}).json()["id"]
    client.post(f"/api/calls/{sid}/end")
    r2 = client.post(f"/api/calls/{sid}/end")
    assert r2.status_code == 200
    assert r2.json()["status"] == "ended"


def test_end_call_unknown_session_returns_404(client: TestClient) -> None:
    r = client.post("/api/calls/sess-nope/end")
    assert r.status_code == 404


def test_save_memory_returns_summary_and_id(client: TestClient) -> None:
    sid = client.post("/api/calls/start", json={"patientId": "pt-0001"}).json()["id"]
    client.post(f"/api/calls/{sid}/end")
    r = client.post(f"/api/calls/{sid}/save-memory")
    assert r.status_code == 200
    body = r.json()
    assert body["saved"] is True
    assert body["memoryId"]
    assert "Harold Whitman" in body["summary"]
    assert body["patientId"] == "pt-0001"


def test_save_memory_writes_to_supermemory_recall(client: TestClient) -> None:
    sid = client.post("/api/calls/start", json={"patientId": "pt-0001"}).json()["id"]
    client.post(f"/api/calls/{sid}/end")
    client.post(f"/api/calls/{sid}/save-memory")

    g = client.get("/api/memory/pt-0001")
    items = g.json()["items"]
    assert len(items) == 1
    assert items[0]["metadata"]["source"] == "live_call"
    assert items[0]["metadata"]["sessionId"] == sid


def test_save_memory_unknown_session_returns_404(client: TestClient) -> None:
    r = client.post("/api/calls/sess-nope/save-memory")
    assert r.status_code == 404


def test_transcript_endpoint_returns_empty_in_simulation(client: TestClient) -> None:
    sid = client.post("/api/calls/start", json={"patientId": "pt-0001"}).json()["id"]
    r = client.get(f"/api/calls/{sid}/transcript")
    assert r.status_code == 200
    body = r.json()
    assert body["sessionId"] == sid
    assert body["transcript"] == []


# ----------------------------------------------------------------- helpers

def test_build_variables_includes_required_fields() -> None:
    patient = {
        "id": "pt-0001",
        "demographics": {
            "firstName": "Harold",
            "lastName": "Whitman",
            "dateOfBirth": "1948-03-12",
            "preferredLanguage": "English",
        },
        "careTeam": {"primaryCareProvider": "Dr. Anita Rao, MD"},
        "problemList": [
            {"condition": "Heart failure"},
            {"condition": "Type 2 diabetes"},
        ],
    }
    v = _build_variables(patient)
    assert v["patient_id"] == "pt-0001"
    assert v["patient_first_name"] == "Harold"
    assert v["patient_last_name"] == "Whitman"
    assert v["preferred_language"] == "English"
    assert v["primary_provider"] == "Dr. Anita Rao, MD"
    assert v["active_problems"] == ["Heart failure", "Type 2 diabetes"]


async def test_summarize_call_deterministic_includes_first_and_last() -> None:
    patient = {"demographics": {"firstName": "Harold", "lastName": "Whitman"}}
    dialogue = [
        {"speaker": "Nurse", "text": "Hello."},
        {"speaker": "Harold Whitman", "text": "I'm worried about my weight."},
        {"speaker": "Nurse", "text": "I'll have the doctor call you back."},
    ]
    summary = await _summarize_call(patient, dialogue)
    assert "Harold Whitman" in summary
    assert "worried about my weight" in summary
    assert "doctor call you back" in summary


async def test_summarize_call_empty_dialogue() -> None:
    patient = {"demographics": {"firstName": "Harold", "lastName": "Whitman"}}
    summary = await _summarize_call(patient, [])
    assert "Harold Whitman" in summary
    assert "No transcript captured" in summary
