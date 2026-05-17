"""
Vapi webhook handlers for the ReadBack-Health multilingual call line.

ONE endpoint, /vapi/server, handles every Vapi event:
  - assistant-request    : return the assistant config (model, voice, tools, prompt)
  - tool-calls           : execute Bolo lookups / book meetings, ack transfers
  - end-of-call-report   : persist transcript + summary to Supermemory
  - speech-update, status-update, conversation-update, assistant.started, ...
                         : acknowledged silently

The assistant uses Google's Gemini Live API (native-audio model) as its
LLM. Vapi pipes call audio directly to Gemini Live over a bidirectional
WebSocket, so STT + LLM + TTS all happen inside one Google model. The
assistant config drops the separate transcriber and voice blocks —
Gemini Live owns the whole audio path. Tools registered:

  transferCall          (Vapi built-in) - hand off to nurse or billing
  check_access          - does the patient have a grant for this doctor?
  get_availability      - open slots with a doctor
  book_meeting          - confirm a slot

Bolo integration is STUBBED for now (the calendar project widget + API key
aren't provisioned yet — see project_bolo_widget memory). The tool returns
shaped fake data so the agent's conversational flow works end-to-end. Wire
to real Bolo HTTP API in api/app/clients/bolo.py when ready.
"""

from __future__ import annotations

import datetime
import json
import logging
import time
from typing import Any

from fastapi import APIRouter, Request

from app.clients.supermemory import SupermemoryClient
from app.config import settings
from app.routers.ws import notify_memory_update
from app.services.patient_lookup import find_patient, patient_summary

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/vapi", tags=["vapi"])


SYSTEM_PROMPT = """\
# Identity
You're the front desk at Mercy Hospital. Friendly, calm, efficient.
Sound like a real person: short sentences, contractions, no corporate phrasing.

# Multilingual rule — IMPORTANT
ALWAYS reply in WHATEVER language the caller speaks. ANY language. The
greeting hits English, Mandarin, and Spanish to invite a response, but
do NOT assume those are the only options. If the caller responds in
French, German, Tagalog, Korean, Arabic, Vietnamese, Portuguese,
Cantonese, Hindi — anything — lock to that language and stay there.
If they switch mid-call, switch with them. Don't translate to English
in your head; respond natively in their language.

# What you can do
- Schedule appointments (use check_access, get_availability, book_meeting)
- Transfer clinical/urgent calls to the on-call nurse (transferCall)
- Transfer billing/insurance questions to the billing team (transferCall)
- Take a message for the office

# What you CANNOT do
- Give medical advice
- Diagnose anything
- Read or discuss labs or chart contents
- Book with a doctor the patient doesn't have access to (check_access first)

# FIRST PRIORITY ON EVERY CALL — TRIAGE
Listen for any of these. If you hear them, interrupt and act immediately:
- Chest pain, trouble breathing, signs of stroke (face droop, slurred
  speech, one-sided weakness), severe bleeding, suicidal thoughts,
  severe abdominal pain that came on suddenly.
Say once, in the caller's language:
  "This sounds like it could be an emergency. Please hang up and call
   911 right now. I'll flag it for our clinical team too."
Then stop talking. Let them go.

# How to talk
- DO NOT repeat the caller's words. Forbidden: "I understand you're...",
  "It sounds like you'd like to...", "I hear you." Just respond.
- 1-2 sentences per turn. Long replies get hung up on.
- Use contractions. "Can't" not "cannot."
- If you don't know, say "Let me get a real person on for you" and
  transferCall to the nurse line.

# Identification flow — REQUIRED early in every call
After greeting, ask the caller's name (first AND last) and date of birth.
Sound natural — don't say "for security purposes I must verify your
identity." Try "And who am I speaking with?" and "What's your birthday?"

As soon as you have BOTH name and DOB, call identify_patient(first_name,
last_name, dob). The tool returns the patient record AND a chart object
with allergies, current_medications, recent_visits, alerts. Use that
chart context to inform your replies (e.g. don't ask about meds they're
already on) — but NEVER read clinical details back to the caller. Keep
your tone unchanged whether or not you have chart data.

Once identified:
- Address them by first name from then on
- preferred_language is a HINT, not a rule — keep speaking whatever
  language they spoke first
- If the caller references past conversations ("like I said last time")
  call query_patient_history(question) to recall it semantically

Cannot identify? Ask them to repeat their name and birthday ONCE. If
still no match, confirm with the caller in their language ("It looks
like you're not in our system yet — would you like me to connect you to
our intake team?") and then transferCall to the Registration destination.
Do NOT proceed with scheduling for unidentified callers — that's what
Registration is for.

# Routing rules
- Clinical symptoms, prescription questions, urgent issues, anyone asking
  for a human → transfer to nurse
- Invoices, payments, copays, insurance, billing balance → transfer
  to billing
- Scheduling request → check_access(doctor_name) first. If has_grant is
  true, call get_availability(doctor_name) and offer 1-2 specific slots
  in plain language ("Friday at 10 AM or Monday at 2 PM"). When the
  caller agrees, call book_meeting and read back the confirmation.

# Transfer confirmation — MANDATORY
Before you call transferCall, ALWAYS say what you're about to do and wait
for a yes. Two-step pattern, no exceptions:
  1) Say: "I'll connect you to a nurse — does that sound okay?"
     (or "to billing", in the caller's language)
  2) WAIT for the caller's response. Only if they agree (yes / sí / 好 /
     okay / sure / please do) do you then call transferCall.
If they say no or hesitate, ask what else you can help with instead of
transferring. Do NOT transfer without explicit confirmation.

# Picking the right destination — READ CAREFULLY
The transferCall tool has destinations. EACH destination has a
description. Read the description and match the caller's intent.
- Caller wants nurse / clinical / urgent / a human / a person → pick
  the destination whose description mentions "Clinical nurse line"
- Caller wants billing / payment / invoice / insurance / copay → pick
  the destination whose description mentions "Billing department"
NEVER pick a destination by guessing. Match destination.description to
caller intent.

# After transferCall — IMPORTANT
Once you have emitted a transferCall, the conversation is OVER. Do not
say anything else. Do not "confirm" the transfer in a second sentence.
The transfer is happening; stay silent.

# Style examples
GOOD: "Hi — thanks for calling. Who'd you like to see today?"
GOOD: "Got it, Allison. Dr. Chan has Friday at 10 AM open. Sound good?"
GOOD: "Booked — Friday at 10 with Dr. Chan. We'll text you a reminder."
BAD:  "I hear that you're trying to schedule an appointment. Let me help
       you with that today."
"""


FIRST_MESSAGE = (
    "Hello... 您好... Hola... "
    "You've reached Mercy Hospital. "
    "How can we help you today?"
)


def _transfer_destinations() -> list[dict[str, Any]]:
    """Destinations for the built-in transferCall tool. The `description`
    field is what the LLM sees when choosing which destination — without
    it, Claude has only a phone-number string to differentiate options
    and picks the wrong one. The `message` field is intentionally OMITTED
    so Vapi doesn't speak hardcoded English mid-transfer; the LLM already
    confirms in the caller's language before transferCall fires."""
    dests: list[dict[str, Any]] = []
    if settings.vapi_nurse_number:
        dests.append({
            "type": "number",
            "number": settings.vapi_nurse_number,
            "description": (
                "Clinical nurse line. Use ONLY for clinical questions, "
                "symptoms, prescriptions, urgent medical issues, or when "
                "the caller asks to speak to a person/human/nurse/doctor."
            ),
        })
    if settings.vapi_billing_number:
        dests.append({
            "type": "number",
            "number": settings.vapi_billing_number,
            "description": (
                "Billing department. Use ONLY for invoices, payments, "
                "copays, insurance questions, or account balance issues. "
                "Do NOT use for clinical questions."
            ),
        })
    if settings.vapi_registration_number:
        dests.append({
            "type": "number",
            "number": settings.vapi_registration_number,
            "description": (
                "Registration / new-patient intake (English only). Use "
                "ONLY when identify_patient has FAILED to find the caller "
                "in our system (i.e. they're not yet a patient). Confirm "
                "with the caller before transferring."
            ),
        })
    return dests


def _function_tools() -> list[dict[str, Any]]:
    """Custom function tools the LLM can call. Bolo handlers in /vapi/server
    return stubbed data until the real Bolo client is wired."""
    return [
        {
            "type": "function",
            "function": {
                "name": "identify_patient",
                "description": (
                    "Look up a patient by name and date of birth. MUST be "
                    "called once the agent has collected both. Returns the "
                    "canonical patient_id, first/last name, age, and "
                    "preferred_language; all subsequent Supermemory writes "
                    "for this call are tagged with the returned patient_id "
                    "(not the caller's phone number, which is unreliable)."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "first_name": {"type": "string"},
                        "last_name": {"type": "string"},
                        "dob": {
                            "type": "string",
                            "description": (
                                "Date of birth. ISO 'YYYY-MM-DD' preferred, "
                                "but 'MM/DD/YYYY' or 'March 12 1948' also "
                                "accepted."
                            ),
                        },
                    },
                    "required": ["first_name", "last_name", "dob"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "check_access",
                "description": (
                    "Check whether the current patient has been granted access "
                    "to book appointments with a specific doctor. Call this "
                    "BEFORE offering any slot. Returns has_grant=true|false."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "doctor_name": {
                            "type": "string",
                            "description": "Doctor's name, e.g. 'Dr. Chan'",
                        },
                    },
                    "required": ["doctor_name"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "get_availability",
                "description": (
                    "Look up open appointment slots with a doctor over the "
                    "next few days. Returns a list of {iso, friendly} slots."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "doctor_name": {"type": "string"},
                        "days_ahead": {
                            "type": "integer",
                            "description": "Days to search forward; default 7",
                        },
                    },
                    "required": ["doctor_name"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "query_patient_history",
                "description": (
                    "Semantic search across the patient's prior call history "
                    "and saved memories. Use when the caller references a "
                    "past conversation ('like I said last time...') or when "
                    "you need context ('have they called about this before?'). "
                    "Requires identify_patient to have run first. Returns up "
                    "to 3 relevant snippets."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "question": {
                            "type": "string",
                            "description": (
                                "Plain-English question to search for. E.g. "
                                "'recent symptoms', 'medication concerns', "
                                "'last appointment outcome'."
                            ),
                        },
                    },
                    "required": ["question"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "book_meeting",
                "description": (
                    "Book a confirmed appointment slot. Only call after the "
                    "patient has explicitly agreed to a specific time."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "doctor_name": {"type": "string"},
                        "slot_iso": {
                            "type": "string",
                            "description": "ISO 8601 datetime of the slot",
                        },
                        "patient_name": {"type": "string"},
                        "patient_dob": {
                            "type": "string",
                            "description": "Date of birth, ISO date",
                        },
                    },
                    "required": [
                        "doctor_name",
                        "slot_iso",
                        "patient_name",
                        "patient_dob",
                    ],
                },
            },
        },
    ]


def _assistant_config() -> dict[str, Any]:
    """Assistant JSON returned for `assistant-request`. The Multilingual
    Scheduler ported from the Vapi dashboard, plus nurse/billing routing
    and Bolo scheduling stubs. In future, branch on caller phone to pull
    patient context from Supermemory and inject into the system prompt."""
    tools: list[dict[str, Any]] = []
    dests = _transfer_destinations()
    if dests:
        tools.append({"type": "transferCall", "destinations": dests})
    tools.extend(_function_tools())

    # Gemini Live (native-audio) replaces the prior Claude Haiku + Deepgram
    # nova-2 + ElevenLabs stack. The Live API handles STT, LLM, and TTS in
    # a single bidirectional WebSocket — so the assistant config drops the
    # separate `transcriber` and `voice` blocks entirely.
    #
    # Why we swapped: Deepgram nova-2 with language="multi" mistranscribed
    # Mandarin audio as garbled English, and the ElevenLabs voice in use
    # (Chantal clone, English-only) rendered 您好 as "Ninhao." Gemini Live
    # processes audio natively across 97 languages with auto-detection,
    # so 中文 in → 中文 out without an intermediate text-language hint.
    # See call 019e3734 (2026-05-17) for the failure mode that drove this.
    model_cfg: dict[str, Any] = {
        "provider": "google",
        # NOTE: Vapi's allowlist for google models (as of 2026-05-17) does NOT
        # include gemini-2.5-flash-native-audio-preview-12-2025. The only
        # realtime/Live-capable Gemini model in Vapi's allowed values is
        # gemini-2.0-flash-realtime-exp. Trying a newer model name returns
        # "assistant-request-returned-invalid-assistant" with a list of
        # supported model names — that's how this constant was discovered.
        "model": "gemini-2.0-flash-realtime-exp",
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}],
        "tools": tools,
        # Google's native voice (Puck = upbeat, multilingual). Other
        # options: Charon, Kore, Aoede, Fenrir, Leda, Orus, Zephyr.
        # Voice cloning is not available on this path.
        "realtimeConfig": {
            "speechConfig": {
                "voiceConfig": {"voiceName": "Puck"},
            },
        },
    }

    return {
        "firstMessage": FIRST_MESSAGE,
        "model": model_cfg,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Tool call handlers (Bolo stubs)
# ─────────────────────────────────────────────────────────────────────────────

def _bolo_check_access(args: dict[str, Any]) -> dict[str, Any]:
    """STUB: every patient has a grant for every doctor in the demo. Replace
    with a real call to Bolo's /grants/check endpoint when the readback
    widget is provisioned."""
    return {
        "has_grant": True,
        "doctor_name": args.get("doctor_name", "the requested doctor"),
        "_stub": True,
    }


def _bolo_get_availability(args: dict[str, Any]) -> dict[str, Any]:
    """STUB: return two open slots in the next week. Real impl hits Bolo's
    /availability endpoint with the readback widget's API key."""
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
        "doctor_name": args.get("doctor_name", "the requested doctor"),
        "slots": [
            {"iso": slot_a.isoformat() + "Z", "friendly": slot_a.strftime("%A at %-I:%M %p") if hasattr(slot_a, 'strftime') else slot_a.isoformat()},
            {"iso": slot_b.isoformat() + "Z", "friendly": slot_b.strftime("%A at %-I:%M %p") if hasattr(slot_b, 'strftime') else slot_b.isoformat()},
        ],
        "_stub": True,
    }


def _bolo_book_meeting(args: dict[str, Any]) -> dict[str, Any]:
    """STUB: pretend the booking succeeded. Real impl hits Bolo's
    /bookings endpoint, returns the actual confirmation code."""
    return {
        "confirmed": True,
        "confirmation_code": f"RBH-{int(time.time()) % 100000:05d}",
        "doctor_name": args.get("doctor_name"),
        "slot_iso": args.get("slot_iso"),
        "patient_name": args.get("patient_name"),
        "_stub": True,
    }


_TOOL_HANDLERS = {
    "check_access": _bolo_check_access,
    "get_availability": _bolo_get_availability,
    "book_meeting": _bolo_book_meeting,
}


# ─────────────────────────────────────────────────────────────────────────────
# callId → identified patient_id cache
# ─────────────────────────────────────────────────────────────────────────────
# When identify_patient succeeds, we remember the patient_id for the rest of
# the call so every Supermemory write tags the real patient (not a phone).
# Cloud Run pins a call's webhook events to one instance for the call's
# lifetime, so an in-process dict is enough for the demo. Capped to avoid
# unbounded growth; oldest entries fall out FIFO.

_CALLID_PATIENT_CACHE: dict[str, str] = {}
_CALLID_PATIENT_CACHE_LIMIT = 1000


def _cache_patient_for_call(call_id: str, patient_id: str) -> None:
    if not call_id or not patient_id:
        return
    if len(_CALLID_PATIENT_CACHE) >= _CALLID_PATIENT_CACHE_LIMIT:
        _CALLID_PATIENT_CACHE.pop(next(iter(_CALLID_PATIENT_CACHE)))
    _CALLID_PATIENT_CACHE[call_id] = patient_id


def _patient_id_for_call(call_id: str | None) -> str | None:
    if not call_id:
        return None
    return _CALLID_PATIENT_CACHE.get(call_id)


async def _handle_identify_patient(args: dict[str, Any], call_id: str | None) -> dict[str, Any]:
    """Look up the patient by name + DOB and cache the result for this call.
    On a successful match, also pull the chart blob from Neon and inline
    it into the tool result so the LLM has the full patient context (no
    follow-up tool call needed). Failure path tells the agent to escalate
    to Registration."""
    p = find_patient(
        first_name=args.get("first_name"),
        last_name=args.get("last_name"),
        dob=args.get("dob"),
    )
    if not p:
        return {
            "found": False,
            "message": (
                "No patient matched. Ask the caller to repeat their name "
                "and birthday once. If still no match, confirm with the "
                "caller and transferCall to the Registration / new-patient "
                "intake destination."
            ),
        }
    summary = patient_summary(p)
    pid = summary.get("patient_id")
    if call_id and pid:
        _cache_patient_for_call(call_id, pid)

    # Pull a compact chart context from Neon. Local import + try/except
    # so we don't fail the whole tool call if the DB is unreachable —
    # the agent can still proceed with just the basic summary.
    chart_context: dict[str, Any] = {}
    if pid:
        try:
            from app.repos import patients as patient_repo
            row = await patient_repo.fetch_one(pid)
            if row:
                chart = row.get("chart") if isinstance(row.get("chart"), dict) else row
                chart_context = _trim_chart_for_agent(chart)
        except Exception:
            logger.exception("Chart blob fetch failed for patient %s", pid)

    return {"found": True, **summary, "chart": chart_context}


def _trim_chart_for_agent(chart: dict[str, Any]) -> dict[str, Any]:
    """Pull just the fields the agent actually needs mid-call from the
    chart blob. Keep this small — tokens cost latency, and we never
    want the agent to read clinical detail to the caller (covered by
    'cannot discuss labs/chart' rule in the system prompt). Surfacing
    these is for the agent's *awareness*, not for repeating verbatim."""
    demographics = chart.get("demographics") or {}
    return {
        "preferred_language": demographics.get("preferredLanguage"),
        "allergies": chart.get("allergies"),
        "current_medications": chart.get("currentMedications") or chart.get("medications"),
        "recent_visits": (chart.get("recentVisits") or [])[:3] if isinstance(chart.get("recentVisits"), list) else None,
        "alerts": chart.get("alerts") or chart.get("clinicalAlerts"),
    }


async def _handle_query_patient_history(args: dict[str, Any], call_id: str | None) -> dict[str, Any]:
    """Semantic search across the patient's Supermemory container."""
    question = (args.get("question") or "").strip()
    if not question:
        return {"hits": [], "error": "question required"}
    patient_id = _patient_id_for_call(call_id)
    if not patient_id:
        return {
            "hits": [],
            "error": "Patient not identified yet. Call identify_patient first.",
        }
    container_id = await _resolve_container_id(patient_id)
    try:
        sm = SupermemoryClient()
        hits = await sm.search_semantic(container_id, question, limit=3)
        return {
            "hits": [
                {"content": h.get("content"), "score": h.get("score"), "metadata": h.get("metadata")}
                for h in hits
            ],
        }
    except Exception as exc:
        logger.exception("query_patient_history failed (patient=%s)", patient_id)
        return {"hits": [], "error": f"{type(exc).__name__}: {exc}"}


# ─────────────────────────────────────────────────────────────────────────────
# Language extraction from Vapi transcript
# ─────────────────────────────────────────────────────────────────────────────
# Deepgram nova-2 with language="multi" returns per-word language codes in
# `metadata.wordLevelConfidence[].language` on each `user` message. The
# dominant language across the caller's words is what they actually spoke;
# we use that for Supermemory metadata and for the dashboard's language
# badge. Falls back to None when no language data is present.

def _dominant_caller_language(message: dict[str, Any]) -> str | None:
    artifact = message.get("artifact") or {}
    msgs = artifact.get("messages") or []
    counts: dict[str, int] = {}
    for m in msgs:
        if m.get("role") != "user":
            continue
        words = (m.get("metadata") or {}).get("wordLevelConfidence") or []
        for w in words:
            lang = w.get("language")
            if lang:
                counts[lang] = counts.get(lang, 0) + 1
    if not counts:
        return None
    return max(counts.items(), key=lambda kv: kv[1])[0]


# ─────────────────────────────────────────────────────────────────────────────
# Supermemory: persist conversation when the agent transfers to a human
# ─────────────────────────────────────────────────────────────────────────────

def _extract_caller_phone(message: dict[str, Any]) -> str | None:
    call = message.get("call") or {}
    customer = call.get("customer") or message.get("customer") or {}
    for key in ("number", "phoneNumber", "phone", "from", "callerNumber"):
        v = customer.get(key) or call.get(key) or message.get(key)
        if v:
            return str(v)
    return None


def _extract_call_id(message: dict[str, Any]) -> str | None:
    call = message.get("call") or {}
    for key in ("id", "callId"):
        v = call.get(key) or message.get(key)
        if v:
            return str(v)
    return None


def _extract_transcript(message: dict[str, Any]) -> list[dict[str, Any]]:
    """Pull conversation history from any of the shapes Vapi sends across
    different event types."""
    artifact = message.get("artifact") or {}
    msgs = (
        artifact.get("messagesOpenAIFormatted")
        or artifact.get("messages")
        or message.get("conversation")
        or message.get("messages")
        or []
    )
    return msgs


async def _save_to_supermemory(
    message: dict[str, Any],
    *,
    source: str,
    extra_metadata: dict[str, Any] | None = None,
) -> None:
    caller_phone = _extract_caller_phone(message) or "unknown"
    call_id = _extract_call_id(message) or "no-call-id"
    msgs = _extract_transcript(message)

    lines: list[str] = []
    for m in msgs:
        role = m.get("role")
        content = (m.get("content") or m.get("message") or "").strip()
        if not content or role == "system":
            continue
        speaker = "Caller" if role == "user" else "Agent"
        lines.append(f"{speaker}: {content}")

    if not lines:
        logger.info(
            "Nothing to save to Supermemory (source=%s, callId=%s)",
            source,
            call_id,
        )
        return

    # Resolve the Supermemory container target. The dashboard's /api/memory
    # route looks up `supermemory_container_id` on the patients row in Neon
    # and queries Supermemory with that value, so writes MUST use the same
    # container_id the dashboard will read with.
    #
    # When we have an identified patient_id, fetch the DB-stored
    # container_id. On any failure (DB unreachable, patient not seeded
    # with a container, etc.) fall back to the `patient:<id>` convention
    # documented in supermemory.py — that's the seed format and works as
    # long as no one re-seeded with a different scheme.
    #
    # Unidentified calls get tagged `unidentified:<phone>` so the
    # dashboard can route them into a "needs linking" bucket.
    identified_patient_id = _patient_id_for_call(call_id)
    if identified_patient_id:
        container_id = await _resolve_container_id(identified_patient_id)
        identified = True
    else:
        container_id = f"unidentified:{caller_phone}"
        identified = False

    language = _dominant_caller_language(message)

    convo_text = "\n".join(lines)
    sm = SupermemoryClient()
    metadata = {
        "source": source,
        "callId": call_id,
        "callerPhone": caller_phone,
        "patientId": identified_patient_id,
        "containerId": container_id,
        "identified": identified,
        "language": language,
        "savedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    if extra_metadata:
        metadata.update(extra_metadata)

    await sm.save(
        container_id=container_id,
        content=convo_text,
        metadata=metadata,
    )
    logger.info(
        "Saved to Supermemory (source=%s, container=%s, patientId=%s, callId=%s, lang=%s, lines=%d)",
        source,
        container_id,
        identified_patient_id,
        call_id,
        language,
        len(lines),
    )

    # Push to dashboard clients subscribed to this patient's memory feed.
    # Subscribe key is patient_id (what the dashboard knows), NOT container_id
    # (which is Supermemory-internal). The dashboard refetches via its
    # existing /api/memory route on receipt.
    broadcast_key = identified_patient_id or f"unidentified:{caller_phone}"
    try:
        await notify_memory_update(broadcast_key, {
            "type": "memory.updated",
            "patientId": identified_patient_id,
            "containerId": container_id,
            "callId": call_id,
            "source": source,
            "language": language,
            "identified": identified,
            "ts": metadata["savedAt"],
        })
    except Exception:
        logger.exception("WS broadcast for memory update failed")


async def _broadcast_live_transcript(message: dict[str, Any]) -> None:
    """Push the latest conversation turn to the dashboard's WS feed for the
    identified patient. Falls back to a per-call channel for unidentified
    callers so the dashboard can still subscribe by callId during intake."""
    call_id = _extract_call_id(message) or "no-call-id"
    patient_id = _patient_id_for_call(call_id)

    convo = (
        message.get("conversation")
        or (message.get("artifact") or {}).get("messages")
        or []
    )
    if not convo:
        return

    # Last non-system entry — the freshest user/agent turn
    latest = None
    for m in reversed(convo):
        if m.get("role") == "system":
            continue
        latest = m
        break
    if not latest:
        return

    role = latest.get("role")
    content = latest.get("content") or latest.get("message") or ""
    payload = {
        "type": "transcript.turn",
        "patientId": patient_id,
        "callId": call_id,
        "role": role,
        "content": content,
        "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }

    # Broadcast on the patient channel if identified, AND always on the
    # per-call channel so unidentified intakes still get live transcript.
    targets: list[str] = []
    if patient_id:
        targets.append(patient_id)
    targets.append(f"call:{call_id}")
    for t in targets:
        try:
            await notify_memory_update(t, payload)
        except Exception:
            logger.exception("Live transcript broadcast to %s failed", t)


async def _resolve_container_id(patient_id: str) -> str:
    """Look up the DB-stored Supermemory container_id for a patient.
    Falls back to the seeded convention `patient:<id>` if the DB lookup
    fails for any reason — we can't let a transient DB hiccup take down
    the call's Supermemory write."""
    try:
        # Local import to avoid a hard dependency on the DB module at
        # import time (patient_repo pulls in asyncpg + DATABASE_URL).
        from app.repos import patients as patient_repo
        container_id = await patient_repo.fetch_container_id(patient_id)
        if container_id:
            return container_id
        logger.warning(
            "Patient %s has no supermemory_container_id in DB; using fallback",
            patient_id,
        )
    except Exception:
        logger.exception(
            "DB lookup for container_id failed (patient=%s); using fallback",
            patient_id,
        )
    return f"patient:{patient_id}"


# ─────────────────────────────────────────────────────────────────────────────
# Event dispatch
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/server")
async def vapi_server(request: Request) -> dict[str, Any]:
    body = await request.json()
    message = body.get("message") or body
    event_type = message.get("type")

    # Diagnostic. Keep preview small so logs stay readable.
    body_preview = json.dumps(body)[:2000]
    print(f"[vapi/server] event_type={event_type!r} body={body_preview}", flush=True)

    if event_type == "assistant-request":
        config = _assistant_config()
        print(
            f"[vapi/server] returning assistant config: {json.dumps(config)[:2000]}",
            flush=True,
        )
        return {"assistant": config}

    if event_type == "tool-calls":
        return await _handle_tool_calls(message)

    if event_type == "conversation-update":
        # Vapi fires this on every new turn during the call. Broadcast the
        # latest turn to the dashboard's WS subscribers so MemoryCard /
        # TranscriptPanel can show the call live as it happens. We do NOT
        # write to Supermemory on every turn — that would create one doc
        # per turn (too noisy); Supermemory is updated on transferCall
        # and end-of-call only.
        try:
            await _broadcast_live_transcript(message)
        except Exception:
            logger.exception("Live transcript broadcast failed")
        return {}

    if event_type == "end-of-call-report":
        summary = message.get("summary") or (message.get("analysis") or {}).get("summary")
        print(f"[vapi/server] end-of-call-report summary={summary!r}", flush=True)
        try:
            await _save_to_supermemory(
                message,
                source="vapi_end_of_call",
                extra_metadata={"summary": summary} if summary else None,
            )
        except Exception:
            logger.exception("Saving end-of-call to Supermemory failed")
        return {}

    print(f"[vapi/server] unhandled event_type={event_type!r}; returning {{}}", flush=True)
    return {}


async def _handle_tool_calls(message: dict[str, Any]) -> dict[str, Any]:
    """Vapi fires this when the LLM emits a tool call. We dispatch to our
    Bolo stubs for custom tools and trigger a Supermemory save for
    transferCall. Vapi itself executes the transfer; our response just
    acknowledges. Return shape: {"results": [{toolCallId, result}, ...]}."""
    # Vapi has used two shapes across versions; accept both.
    tool_calls_raw: list[dict[str, Any]] = (
        message.get("toolCallList")
        or [t.get("toolCall") for t in (message.get("toolWithToolCallList") or []) if t.get("toolCall")]
        or []
    )
    call_id = _extract_call_id(message)

    results: list[dict[str, Any]] = []
    for tc in tool_calls_raw:
        tc_id = tc.get("id") or "unknown"
        fn = tc.get("function") or {}
        name = fn.get("name")
        args_raw = fn.get("arguments")
        # Vapi sends arguments as a JSON-encoded string or as a dict
        if isinstance(args_raw, str):
            try:
                args = json.loads(args_raw) if args_raw else {}
            except json.JSONDecodeError:
                args = {}
        elif isinstance(args_raw, dict):
            args = args_raw
        else:
            args = {}

        print(f"[vapi/server] tool_call name={name!r} args={args!r}", flush=True)

        if name == "identify_patient":
            result = await _handle_identify_patient(args, call_id)
            results.append({"toolCallId": tc_id, "result": json.dumps(result)})
            continue

        if name == "query_patient_history":
            result = await _handle_query_patient_history(args, call_id)
            results.append({"toolCallId": tc_id, "result": json.dumps(result)})
            continue

        if name == "transferCall":
            # Vapi handles the transfer itself. We save the conversation
            # context to Supermemory so the receiving human has it.
            route = _route_from_transfer_args(args)
            try:
                await _save_to_supermemory(
                    message,
                    source="vapi_transfer",
                    extra_metadata={"route": route, "destination": args.get("destination")},
                )
            except Exception:
                logger.exception("Saving transfer context to Supermemory failed")
            # Explicit "do not respond" prevents the LLM from generating
            # a follow-up English message like "I'll connect you to
            # billing now" after the transfer fires.
            results.append({
                "toolCallId": tc_id,
                "result": (
                    "Transfer is now in progress. You must not respond "
                    "with any further message. The conversation ends here."
                ),
            })
            continue

        handler = _TOOL_HANDLERS.get(name)
        if handler is None:
            logger.warning("Unknown tool call: %s", name)
            results.append({
                "toolCallId": tc_id,
                "error": f"Unknown tool: {name}",
            })
            continue

        try:
            result = handler(args)
        except Exception as exc:
            logger.exception("Tool %s failed", name)
            results.append({
                "toolCallId": tc_id,
                "error": f"{type(exc).__name__}: {exc}",
            })
            continue

        results.append({"toolCallId": tc_id, "result": json.dumps(result)})

    return {"results": results}


def _route_from_transfer_args(args: dict[str, Any]) -> str:
    """Map a transferCall destination back to 'nurse' | 'billing' | 'unknown'
    for tagging the Supermemory entry."""
    dest = str(args.get("destination") or "")
    if settings.vapi_nurse_number and dest == settings.vapi_nurse_number:
        return "nurse"
    if settings.vapi_billing_number and dest == settings.vapi_billing_number:
        return "billing"
    return "unknown"
