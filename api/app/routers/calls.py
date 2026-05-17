"""
Call session endpoints.

Session storage is in-memory until Phase 2 wires up Supabase call_sessions.
Each session represents one active or completed patient call.

Lifecycle:
  POST   /api/calls/start          -> create session, place outbound call
  GET    /api/calls/{id}           -> read session state
  POST   /api/calls/{id}/end       -> terminate
  GET    /api/calls/{id}/transcript -> fetch transcript (live mode) or empty
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.clients.agentphone import AgentPhoneClient
from app.clients.supermemory import SupermemoryClient
from app.config import settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/calls", tags=["calls"])


@dataclass
class CallSession:
    id: str
    patient_id: str
    task_id: str | None
    agentphone_call_id: str | None
    status: str  # queued | calling | in_progress | ended | failed
    simulated: bool
    started_at: float
    ended_at: float | None = None
    variables: dict[str, Any] = field(default_factory=dict)


_SESSIONS: dict[str, CallSession] = {}


# ----------------------------------------------------------------- payloads

class StartCallRequest(BaseModel):
    patientId: str
    taskId: str | None = None


class CallStateResponse(BaseModel):
    id: str
    patientId: str
    taskId: str | None
    status: str
    simulated: bool
    agentphoneCallId: str | None
    startedAt: float
    endedAt: float | None


def _to_response(s: CallSession) -> CallStateResponse:
    return CallStateResponse(
        id=s.id,
        patientId=s.patient_id,
        taskId=s.task_id,
        status=s.status,
        simulated=s.simulated,
        agentphoneCallId=s.agentphone_call_id,
        startedAt=s.started_at,
        endedAt=s.ended_at,
    )


# ----------------------------------------------------------------- helpers

def _patients_file() -> Path:
    return Path(__file__).resolve().parent.parent.parent.parent / "data" / "patients.json"


def _load_patient(patient_id: str) -> dict[str, Any] | None:
    try:
        data = json.loads(_patients_file().read_text())
    except FileNotFoundError:
        return None
    for p in data.get("patients", []):
        if p["id"] == patient_id:
            return p
    return None


def _build_variables(patient: dict[str, Any]) -> dict[str, Any]:
    """Per-call context for the hosted AgentPhone agent. The agent's system
    prompt references these variable names; keep keys snake_case for the
    LLM template friendliness."""
    demo = patient["demographics"]
    return {
        "patient_id": patient["id"],
        "patient_first_name": demo["firstName"],
        "patient_last_name": demo["lastName"],
        "patient_dob": demo["dateOfBirth"],
        "preferred_language": demo["preferredLanguage"],
        "primary_provider": patient["careTeam"]["primaryCareProvider"],
        "active_problems": [c["condition"] for c in patient["problemList"]],
    }


# ----------------------------------------------------------------- routes

@router.post("/start", response_model=CallStateResponse)
async def start_call(req: StartCallRequest) -> CallStateResponse:
    patient = _load_patient(req.patientId)
    if not patient:
        raise HTTPException(status_code=404, detail=f"patient {req.patientId} not found")

    client = AgentPhoneClient()
    variables = _build_variables(patient)

    try:
        result = await client.place_call(
            to_number=patient["contact"]["phone"],
            variables=variables,
        )
    except Exception:  # noqa: BLE001
        logger.exception("AgentPhone place_call failed")
        raise HTTPException(status_code=502, detail="failed to place call via AgentPhone") from None

    session = CallSession(
        id=f"sess-{uuid.uuid4().hex[:12]}",
        patient_id=req.patientId,
        task_id=req.taskId,
        agentphone_call_id=result.get("id"),
        status=result.get("status", "calling"),
        simulated=bool(result.get("simulated")),
        started_at=time.time(),
        variables=variables,
    )
    _SESSIONS[session.id] = session
    return _to_response(session)


@router.get("/{session_id}", response_model=CallStateResponse)
async def get_call(session_id: str) -> CallStateResponse:
    session = _SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="session not found")

    if session.status not in ("ended", "failed") and session.agentphone_call_id:
        client = AgentPhoneClient()
        try:
            remote = await client.get_call(session.agentphone_call_id)
            session.status = remote.get("status", session.status)
        except Exception:  # noqa: BLE001
            logger.debug("get_call refresh failed for %s", session_id, exc_info=True)

    return _to_response(session)


@router.post("/{session_id}/end", response_model=CallStateResponse)
async def end_call(session_id: str) -> CallStateResponse:
    session = _SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="session not found")
    if session.status in ("ended", "failed"):
        return _to_response(session)

    if session.agentphone_call_id:
        client = AgentPhoneClient()
        try:
            await client.end_call(session.agentphone_call_id)
        except Exception:  # noqa: BLE001
            logger.exception("AgentPhone end_call failed")

    session.status = "ended"
    session.ended_at = time.time()
    return _to_response(session)


@router.post("/{session_id}/save-memory")
async def save_call_memory(session_id: str) -> dict[str, Any]:
    """Generate a 2-sentence summary of the just-ended call and persist it to
    Supermemory tagged with the patient. Uses OpenAI when OPENAI_API_KEY is
    set; otherwise falls back to a deterministic summary built from the
    historical transcript shown during the (simulated) call."""
    session = _SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="session not found")

    patient = _load_patient(session.patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="patient not found")

    transcript_source = _transcript_for_summary(patient, session)
    summary = await _summarize_call(patient, transcript_source)

    sm = SupermemoryClient()
    result = await sm.save(
        patient_id=session.patient_id,
        content=summary,
        metadata={
            "source": "live_call",
            "sessionId": session.id,
            "callDate": time.strftime("%Y-%m-%d", time.gmtime(session.started_at)),
            "simulated": session.simulated,
            "patientId": session.patient_id,
        },
    )

    return {
        "saved": True,
        "memoryId": result.get("id"),
        "summary": summary,
        "patientId": session.patient_id,
    }


def _transcript_for_summary(patient: dict[str, Any], session: CallSession) -> list[dict[str, str]]:
    """Source dialogue to summarize. In fallback mode we use the patient's
    most recent historical transcript (the same one the frontend animates).
    Once AgentPhone is live we'll swap to get_transcript on the real call."""
    transcripts = patient.get("callTranscripts", [])
    if transcripts:
        return transcripts[0].get("dialogue", [])
    return []


async def _summarize_call(
    patient: dict[str, Any], dialogue: list[dict[str, str]]
) -> str:
    name = f"{patient['demographics']['firstName']} {patient['demographics']['lastName']}"

    if not dialogue:
        return f"Live call with {name}. No transcript captured."

    if settings.openai_api_key:
        try:
            from openai import AsyncOpenAI

            client = AsyncOpenAI(api_key=settings.openai_api_key)
            transcript_text = "\n".join(f"{t['speaker']}: {t['text']}" for t in dialogue)
            resp = await client.chat.completions.create(
                model="gpt-4o-mini",
                temperature=0.2,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You write 2-sentence summaries of clinical phone calls for "
                            "a patient memory file. Capture the topic and the outcome or "
                            "next step. Refer to the patient by first name. No fluff."
                        ),
                    },
                    {
                        "role": "user",
                        "content": f"Patient: {name}\n\nTranscript:\n{transcript_text}",
                    },
                ],
            )
            return resp.choices[0].message.content.strip()
        except Exception:  # noqa: BLE001
            logger.exception("OpenAI summarization failed, falling back to deterministic")

    # Deterministic fallback (same shape as backfill_supermemory.py)
    last_name = patient["demographics"]["lastName"]
    patient_lines = [t for t in dialogue if last_name in t.get("speaker", "")]
    clinician_lines = [t for t in dialogue if last_name not in t.get("speaker", "")]
    first_patient = patient_lines[0]["text"] if patient_lines else ""
    last_clinician = clinician_lines[-1]["text"] if clinician_lines else ""
    parts = [f"Live call with {name}."]
    if first_patient:
        parts.append(f"Patient: {first_patient[:160].rstrip().rstrip('.')}.")
    if last_clinician:
        parts.append(f"Closing guidance: {last_clinician[:160].rstrip().rstrip('.')}.")
    return " ".join(parts)


@router.get("/{session_id}/transcript")
async def get_transcript(session_id: str) -> dict[str, Any]:
    session = _SESSIONS.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="session not found")

    if session.simulated or not session.agentphone_call_id:
        return {"sessionId": session.id, "transcript": [], "simulated": True}

    client = AgentPhoneClient()
    try:
        data = await client.get_transcript(session.agentphone_call_id)
    except Exception:  # noqa: BLE001
        logger.exception("AgentPhone get_transcript failed")
        return {"sessionId": session.id, "transcript": [], "error": "fetch failed"}
    return {"sessionId": session.id, **data}
