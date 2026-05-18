"""
Portable patient/booking tool implementations for the LiveKit IntakeAgent.

These mirror the five custom tools the Vapi assistant exposes
(see api/app/routers/vapi_webhook.py for the source-of-truth shapes),
re-using the same underlying services. They are intentionally framework-
agnostic — the LiveKit agent wraps them with `@function_tool()` in
agent.py; the Vapi webhook keeps calling its own copies. Either side
can evolve without touching the other.

Bolo integration remains stubbed (calendar project's `readback` widget +
API key not yet provisioned — see project_bolo_widget memory). The stubs
return shaped fake data so the agent's conversational flow works end-to-
end against real Supermemory + JSON patient data.
"""

from __future__ import annotations

import datetime
import logging
import os
import time
from typing import Any

from app.clients.supermemory import SupermemoryClient
from app.services.patient_lookup import find_patient, patient_summary

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────────────────────────
# identify_patient
# ─────────────────────────────────────────────────────────────────────────────

async def identify_patient_impl(
    first_name: str,
    last_name: str,
    dob: str,
) -> dict[str, Any]:
    """Look up a patient by name + DOB. Returns patient_id + summary on a hit,
    or {found: False, message: ...} on a miss. The caller (the agent) is
    responsible for caching the returned patient_id on the session so later
    tools (query_patient_history, transfer save) can reference it."""
    patient = find_patient(first_name=first_name, last_name=last_name, dob=dob)
    if not patient:
        return {
            "found": False,
            "message": (
                "No patient matched. Ask the caller to repeat their name "
                "and birthday once. If still no match, confirm with the "
                "caller and transfer to Registration."
            ),
        }
    summary = patient_summary(patient)

    # Inline a trimmed chart context so the agent has awareness without an
    # extra round-trip. Same shape as vapi_webhook._trim_chart_for_agent —
    # surface allergies/meds/visits/alerts only; never ask the agent to
    # read them back to the caller (system-prompt forbids it).
    chart_context = _trim_chart_for_agent(patient)
    return {"found": True, **summary, "chart": chart_context}


def _trim_chart_for_agent(chart: dict[str, Any]) -> dict[str, Any]:
    """Pull just the fields the agent actually needs mid-call. Mirrors
    api/app/routers/vapi_webhook.py:_trim_chart_for_agent so behavior is
    identical between Vapi and LiveKit paths."""
    demographics = chart.get("demographics") or {}
    recent_visits = chart.get("recentVisits")
    return {
        "preferred_language": demographics.get("preferredLanguage"),
        "allergies": chart.get("allergies"),
        "current_medications": chart.get("currentMedications") or chart.get("medications"),
        "recent_visits": recent_visits[:3] if isinstance(recent_visits, list) else None,
        "alerts": chart.get("alerts") or chart.get("clinicalAlerts"),
    }


# ─────────────────────────────────────────────────────────────────────────────
# Bolo stubs (check_access, get_availability, book_meeting)
# ─────────────────────────────────────────────────────────────────────────────
# Identical behavior to api/app/routers/vapi_webhook.py:_bolo_* — swap to
# real Bolo HTTP calls when the readback widget is provisioned in the
# calendar project.

def check_access_impl(doctor_name: str) -> dict[str, Any]:
    """STUB: every patient has a grant for every doctor in the demo."""
    return {
        "has_grant": True,
        "doctor_name": doctor_name,
        "_stub": True,
    }


def get_availability_impl(doctor_name: str, days_ahead: int = 7) -> dict[str, Any]:
    """STUB: return two open slots in the next week."""
    today = datetime.datetime.utcnow().date()
    slot_a = datetime.datetime.combine(
        today + datetime.timedelta(days=2),
        datetime.time(10, 0),
    )
    slot_b = datetime.datetime.combine(
        today + datetime.timedelta(days=5),
        datetime.time(14, 0),
    )
    return {
        "doctor_name": doctor_name,
        "slots": [
            {"iso": slot_a.isoformat() + "Z", "friendly": _friendly_slot(slot_a)},
            {"iso": slot_b.isoformat() + "Z", "friendly": _friendly_slot(slot_b)},
        ],
        "_stub": True,
    }


def _friendly_slot(dt: datetime.datetime) -> str:
    """Day + 12-hour time. %-I isn't portable across Windows; format the
    hour by hand so this works in dev (Windows) and prod (Linux/Cloud Run)."""
    hour_12 = dt.hour % 12 or 12
    ampm = "AM" if dt.hour < 12 else "PM"
    minute = f":{dt.minute:02d}" if dt.minute else ""
    return f"{dt.strftime('%A')} at {hour_12}{minute} {ampm}"


def book_meeting_impl(
    doctor_name: str,
    slot_iso: str,
    patient_name: str,
    patient_dob: str,
) -> dict[str, Any]:
    """STUB: pretend the booking succeeded."""
    return {
        "confirmed": True,
        "confirmation_code": f"RBH-{int(time.time()) % 100000:05d}",
        "doctor_name": doctor_name,
        "slot_iso": slot_iso,
        "patient_name": patient_name,
        "patient_dob": patient_dob,
        "_stub": True,
    }


# ─────────────────────────────────────────────────────────────────────────────
# query_patient_history — Supermemory semantic search scoped to one patient
# ─────────────────────────────────────────────────────────────────────────────

async def query_patient_history_impl(
    patient_id: str | None,
    question: str,
) -> dict[str, Any]:
    """Semantic search against the patient's Supermemory container. The
    SupermemoryClient.save/search_semantic API uses patient_id directly
    (it builds the `patient:<id>` containerTag internally — see
    api/app/clients/supermemory.py)."""
    question = (question or "").strip()
    if not question:
        return {"hits": [], "error": "question required"}
    if not patient_id:
        return {
            "hits": [],
            "error": "Patient not identified yet. Call identify_patient first.",
        }
    try:
        sm = SupermemoryClient()
        hits = await sm.search_semantic(patient_id, question, limit=3)
        return {
            "hits": [
                {
                    "content": h.get("content"),
                    "score": h.get("score"),
                    "metadata": h.get("metadata"),
                }
                for h in hits
            ],
        }
    except Exception as exc:
        logger.exception("query_patient_history failed (patient=%s)", patient_id)
        return {"hits": [], "error": f"{type(exc).__name__}: {exc}"}


# ─────────────────────────────────────────────────────────────────────────────
# Pre-transfer Supermemory save
# ─────────────────────────────────────────────────────────────────────────────

async def save_transfer_context(
    *,
    patient_id: str | None,
    caller_phone: str | None,
    call_id: str | None,
    route: str,  # "nurse" | "billing"
    chat_history_lines: list[str],
    language: str | None = None,
) -> None:
    """Write the pre-transfer transcript snapshot to Supermemory so the
    human picking up has context. Mirrors the data shape that
    api/app/routers/vapi_webhook.py:_save_to_supermemory produces on
    `vapi_transfer` events.

    When patient_id is known we tag with the real patient. Otherwise we
    fall back to a `unidentified:<phone>` tag and a phony patient_id
    string so the dashboard's "needs linking" bucket still receives it.
    """
    if not chat_history_lines:
        logger.info("No chat history to save pre-transfer (call=%s)", call_id)
        return

    tag_patient_id = patient_id or f"unidentified:{caller_phone or 'unknown'}"
    metadata = {
        "source": "livekit_transfer",
        "callId": call_id,
        "callerPhone": caller_phone,
        "patientId": patient_id,
        "identified": bool(patient_id),
        "route": route,
        "language": language,
        "savedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    facts = await _extract_call_facts(chat_history_lines, language)

    try:
        sm = SupermemoryClient()
        await sm.save(
            patient_id=tag_patient_id,
            content=facts,
            metadata=metadata,
        )
        logger.info(
            "Saved fact summary to Supermemory (patient=%s, route=%s, facts_chars=%d, source_lines=%d)",
            tag_patient_id,
            route,
            len(facts),
            len(chat_history_lines),
        )
    except Exception:
        logger.exception("Pre-transfer Supermemory save failed (patient=%s)", tag_patient_id)


async def _extract_call_facts(
    chat_history_lines: list[str],
    language: str | None,
) -> str:
    """Distill the raw transcript into 5-10 standalone bullet facts for the
    clinician picking up. Falls back to a truncated transcript if the
    extraction LLM is unreachable so the save still produces something."""
    transcript = "\n".join(chat_history_lines)
    fallback = transcript if len(transcript) <= 2000 else transcript[:2000] + "\n... (truncated; extraction unavailable)"

    if not os.environ.get("OPENAI_API_KEY"):
        logger.warning("OPENAI_API_KEY not set; skipping fact extraction")
        return fallback

    prompt = (
        "You are summarizing a phone call between a hospital front-desk agent "
        "and a patient, for the clinician about to pick up. Output 5-10 short "
        "bullet facts, one per line, each starting with '- '. Each fact must "
        "be standalone and self-contained (a clinician reading just that line "
        "should understand it). Cover: caller identity (name, DOB if shared), "
        "language spoken, reason for call / chief complaint, any clinical "
        "context the caller volunteered (recent surgeries, current symptoms, "
        "medications mentioned), what the agent already did (booking, lookup, "
        "etc.), what the caller is asking for now, and any open questions the "
        "agent could not answer. Do NOT include greetings, pleasantries, or "
        "filler. NO preamble, NO headers, NO closing remarks. Just bullets.\n\n"
        f"Caller language (detected): {language or 'unknown'}\n\n"
        f"Transcript:\n{transcript}"
    )

    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI()
        resp = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )
        text = (resp.choices[0].message.content or "").strip()
        return text if text else fallback
    except Exception:
        logger.exception("OpenAI fact extraction failed; saving truncated transcript")
        return fallback
