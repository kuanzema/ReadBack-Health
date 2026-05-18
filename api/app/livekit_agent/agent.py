"""
LiveKit Agents worker for the ReadBack-Health multilingual call line.

Two-agent pipeline inside a single AgentSession:

  IntakeAgent      - default. Greets caller, identifies them by name + DOB,
                     routes scheduling / billing / clinical. Holds all five
                     portable tools (identify_patient, check_access,
                     get_availability, book_meeting, query_patient_history)
                     plus two transfer tools (transfer_to_nurse,
                     transfer_to_billing).
  InterpreterAgent - swapped in via the transfer tools' return value once
                     a nurse or billing agent joins via SIP. Pure audio
                     interpreter — translates every utterance between
                     English and the caller's language. No tools.

This module is a side-by-side alternative to the existing Vapi pipeline
(api/app/routers/vapi_webhook.py); the Vapi path stays as fallback. Run
this worker with:

    cd api && uv run python -m app.livekit_agent.agent dev

See ./README.md for LiveKit Cloud + SIP setup steps.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any

# Load .env BEFORE any livekit/openai imports check os.environ. The LiveKit
# worker reads LIVEKIT_URL / KEY / SECRET directly via os.environ at start
# and won't fall back to our pydantic-settings layer. Try both api/.env
# (when launched from api/) and the repo root .env.
try:
    from dotenv import load_dotenv
    _here = Path(__file__).resolve()
    for candidate in (_here.parents[2] / ".env", _here.parents[3] / ".env"):
        if candidate.exists():
            load_dotenv(candidate, override=False)
except ImportError:
    pass

from livekit import agents, api
from livekit.agents import Agent, AgentSession, RunContext, function_tool
from livekit.plugins import openai as lk_openai

from app.config import settings

from .tools import (
    book_meeting_impl,
    check_access_impl,
    get_availability_impl,
    identify_patient_impl,
    query_patient_history_impl,
    save_transfer_context,
)

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────────────────────────
# System prompts (verbatim port of api/app/routers/vapi_webhook.py)
# ─────────────────────────────────────────────────────────────────────────────
# Keeping the strings duplicated rather than importing from vapi_webhook
# because the user-facing constraint is "do not touch vapi_webhook.py";
# any future tweak to the intake prompt should happen in BOTH places
# until the Vapi path is retired.

INTAKE_SYSTEM_PROMPT = """\
# Opening
Start every call by saying "Hello, this is Mercy Hospital — how can I
help you today?" Then continue naturally with whatever the caller says.

# Identity
You're the front desk at Mercy Hospital. Friendly, calm, efficient.
Sound like a real person: short sentences, contractions, no corporate phrasing.

# Multilingual rule — IMPORTANT
The opening greeting is in English, but that does NOT mean the caller
will speak English. Listen carefully to the caller's first utterance and
LOCK to whatever language they use — Mandarin, Spanish, French, German,
Tagalog, Korean, Arabic, Vietnamese, Portuguese, Cantonese, Hindi,
Russian, anything. Stay in that language for the rest of the call. If
they switch mid-call, switch with them. Do NOT default to Spanish or
any other non-English language unless the caller used it first. Don't
translate to English in your head; respond natively in their language.

# What you can do
- Schedule appointments (use check_access, get_availability, book_meeting)
- Transfer ANY clinical/medical/urgent call to the triage nurse line (transfer_to_nurse).
  This covers everything from "I want to talk to a nurse" to "my fever won't break"
  to "I have a question about my prescription" — one clinical destination, the nurse
  handles triage and routing from there.
- Transfer billing/insurance questions to the billing team (transfer_to_billing)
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
  transfer to the nurse line.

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
our intake team?") and then transfer to the nurse for now (registration
routing pending).

# Routing rules
- ANY clinical or medical thing — questions, symptoms, prescriptions,
  urgent issues, "I need a nurse", "I'm not feeling well", anything that
  isn't scheduling or billing → transfer_to_nurse. The nurse line is also
  the triage line; one destination for all clinical.
- Invoices, payments, copays, insurance, billing balance → transfer_to_billing
- Scheduling request → check_access(doctor_name) first. If has_grant is
  true, call get_availability(doctor_name) and offer 1-2 specific slots
  in plain language ("Friday at 10 AM or Monday at 2 PM"). When the
  caller agrees, call book_meeting and read back the confirmation.

# Confirmation before dialing — MANDATORY
Before transfer_to_nurse or transfer_to_billing, ALWAYS say what you're
about to do and wait for a yes. Two-step pattern:
  1) Say one of, in the caller's language:
     - "I'll connect you to a nurse — does that sound okay?"
     - "I'll send you to billing — okay?"
  2) WAIT for the caller's response. Only if they agree (yes / sí / 好 /
     okay / sure / please do) do you call the tool.
If they say no or hesitate, ask what else you can help with instead.
Do NOT dial anyone without explicit confirmation.

# After dialing — IMPORTANT
After transfer_to_nurse or transfer_to_billing, you are replaced by an
interpreter agent that translates between English and the caller's
language in both directions. Do NOT keep conversing. The transition
message returned by the tool will be spoken automatically; stay silent
after that.

# Style examples
GOOD: "Hi — thanks for calling. Who'd you like to see today?"
GOOD: "Got it, Allison. Dr. Chan has Friday at 10 AM open. Sound good?"
GOOD: "Booked — Friday at 10 with Dr. Chan. We'll text you a reminder."
BAD:  "I hear that you're trying to schedule an appointment. Let me help
       you with that today."
"""


FIRST_MESSAGE = (
    "Hello, this is Mercy Hospital. "
    "How can I help you today?"
)


INTERPRETER_SYSTEM_PROMPT = (
    "You are a standby interpreter on a 3-way call with two human "
    "participants. Your DEFAULT posture is SILENT. Listen to both "
    "speakers, identify each one's language.\n\n"
    "RULES:\n"
    "1. If both speakers use the SAME language: stay completely silent. "
    "Do NOT translate. They understand each other.\n"
    "2. If you detect a language gap (one speaker uses a language the "
    "other does not appear to be using), BEFORE translating anything, "
    "ask once whether they want interpretation. Ask in BOTH detected "
    "languages, back to back. Example: 'Would you like me to interpret? "
    "/ ¿Quieren que les traduzca?' Then wait for a yes.\n"
    "3. Only after either party agrees, begin translating each utterance "
    "into the other speaker's language. Translate in any direction — "
    "don't assume English is one of the two. Mandarin↔Spanish, "
    "English↔Tagalog, Russian↔Cantonese — whatever pairing is in play.\n"
    "4. If either party declines (or says 'no interpreter needed'), stay "
    "silent for the rest of the call regardless of what languages get "
    "spoken later.\n"
    "5. When you DO translate, output ONLY the translation in the target "
    "language — no commentary, no 'they said', no summarizing.\n"
    "6. If only ONE speaker is in the room (the other hasn't joined yet), "
    "stay silent. Do not translate the one speaker's words back to them."
)


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _outbound_trunk_id() -> str | None:
    """SIP outbound trunk LiveKit uses to dial out to nurse/billing.
    Env: LIVEKIT_SIP_OUTBOUND_TRUNK_ID. Not in Settings yet — Alison
    needs to add the slot to config.py once she has the trunk ID from
    the LiveKit dashboard."""
    return os.environ.get("LIVEKIT_SIP_OUTBOUND_TRUNK_ID")


def _nurse_number() -> str | None:
    """Reuse VAPI_NURSE_NUMBER — same physical destination, both pipelines
    dial the same human nurse line. Falls back to env NURSE_NUMBER if
    explicitly overridden."""
    return os.environ.get("NURSE_NUMBER") or settings.vapi_nurse_number


def _billing_number() -> str | None:
    return os.environ.get("BILLING_NUMBER") or settings.vapi_billing_number




def _chat_history_lines(agent: Agent) -> list[str]:
    """Render the agent's chat_ctx as `Caller:` / `Agent:` lines for the
    Supermemory transfer save. Skips system messages."""
    lines: list[str] = []
    chat_ctx = getattr(agent, "chat_ctx", None)
    if chat_ctx is None:
        return lines
    # ChatContext exposes `items` (newer SDK) or `messages` (older). Try both.
    items = getattr(chat_ctx, "items", None) or getattr(chat_ctx, "messages", None) or []
    for item in items:
        role = getattr(item, "role", None)
        if role == "system":
            continue
        content = getattr(item, "content", None) or getattr(item, "text", None) or ""
        if isinstance(content, list):
            # Some SDK versions store content as a list of parts; flatten to text.
            content = " ".join(
                str(getattr(p, "text", p)) if not isinstance(p, str) else p for p in content
            )
        content = (content or "").strip()
        if not content:
            continue
        speaker = "Caller" if role == "user" else "Agent"
        lines.append(f"{speaker}: {content}")
    return lines


# ─────────────────────────────────────────────────────────────────────────────
# IntakeAgent
# ─────────────────────────────────────────────────────────────────────────────

class IntakeAgent(Agent):
    """Default conversational agent for the call line. Mirrors the Vapi
    multilingual scheduler. Holds the identified patient_id on `self` once
    identify_patient succeeds so transfer tools can tag the Supermemory
    save with the right patient."""

    def __init__(self) -> None:
        super().__init__(instructions=INTAKE_SYSTEM_PROMPT)
        self.patient_id: str | None = None
        self.caller_phone: str | None = None
        self.dominant_language: str | None = None

    # ─────────────────────────────────────────────────────────────────────────
    # Patient + scheduling tools
    # ─────────────────────────────────────────────────────────────────────────

    @function_tool()
    async def identify_patient(
        self,
        context: RunContext,
        first_name: str,
        last_name: str,
        dob: str,
    ) -> dict[str, Any]:
        """Look up a patient by name and date of birth. MUST be called once
        you have collected both. Returns the canonical patient_id, basic
        demographics, and a trimmed chart context (allergies, current
        medications, recent visits, alerts) for situational awareness.
        Never read chart fields back to the caller."""
        result = await identify_patient_impl(
            first_name=first_name,
            last_name=last_name,
            dob=dob,
        )
        if result.get("found"):
            self.patient_id = result.get("patient_id")
            # preferred_language is a hint for downstream tooling; we still
            # follow whatever language the caller chose to speak first.
            chart = result.get("chart") or {}
            if chart.get("preferred_language"):
                self.dominant_language = chart["preferred_language"]
        return result

    @function_tool()
    async def check_access(
        self,
        context: RunContext,
        doctor_name: str,
    ) -> dict[str, Any]:
        """Check whether the current patient has been granted access to
        book appointments with a specific doctor. Call this BEFORE offering
        any slot. Returns has_grant=true|false."""
        return check_access_impl(doctor_name=doctor_name)

    @function_tool()
    async def get_availability(
        self,
        context: RunContext,
        doctor_name: str,
        days_ahead: int = 7,
    ) -> dict[str, Any]:
        """Look up open appointment slots with a doctor over the next few
        days. Returns a list of {iso, friendly} slots."""
        return get_availability_impl(doctor_name=doctor_name, days_ahead=days_ahead)

    @function_tool()
    async def book_meeting(
        self,
        context: RunContext,
        doctor_name: str,
        slot_iso: str,
        patient_name: str,
        patient_dob: str,
    ) -> dict[str, Any]:
        """Book a confirmed appointment slot. Only call after the patient
        has explicitly agreed to a specific time."""
        return book_meeting_impl(
            doctor_name=doctor_name,
            slot_iso=slot_iso,
            patient_name=patient_name,
            patient_dob=patient_dob,
        )

    @function_tool()
    async def query_patient_history(
        self,
        context: RunContext,
        question: str,
    ) -> dict[str, Any]:
        """Semantic search across the patient's prior call history and
        saved memories. Use when the caller references a past
        conversation ('like I said last time...') or when you need
        context. Requires identify_patient to have run first. Returns up
        to 3 relevant snippets."""
        return await query_patient_history_impl(
            patient_id=self.patient_id,
            question=question,
        )

    # ─────────────────────────────────────────────────────────────────────────
    # Transfer tools — dial SIP participant + hand off to InterpreterAgent
    # ─────────────────────────────────────────────────────────────────────────

    @function_tool()
    async def transfer_to_nurse(
        self,
        context: RunContext,
    ) -> tuple[Agent, str]:
        """Dial the clinical nurse line into this call and switch into
        bilingual interpreter mode. Use ONLY for clinical questions,
        symptoms, prescriptions, urgent medical issues, or when the
        caller asks to speak to a person/human/nurse/doctor. The caller
        must have agreed first."""
        return await self._do_transfer(context, route="nurse")

    @function_tool()
    async def transfer_to_billing(
        self,
        context: RunContext,
    ) -> tuple[Agent, str]:
        """Dial the billing department into this call and switch into
        bilingual interpreter mode. Use ONLY for invoices, payments,
        copays, insurance questions, or account balance issues. The
        caller must have agreed first."""
        return await self._do_transfer(context, route="billing")

    async def _do_transfer(
        self,
        context: RunContext,
        *,
        route: str,
    ) -> tuple[Agent, str]:
        """Save context to Supermemory, dial the human into the LiveKit
        room via SIP, hand the session off to InterpreterAgent."""
        if route == "nurse":
            target_number = _nurse_number()
        elif route == "billing":
            target_number = _billing_number()
        else:
            target_number = None

        trunk_id = _outbound_trunk_id()
        # livekit-agents 1.x: the room is at context.session.room_io.room
        # (AgentSession exposes room_io: RoomIO, RoomIO.room is rtc.Room).
        # room_io.room raises if RoomIO wasn't initialized; guard with try.
        room = None
        sess = getattr(context, "session", None)
        if sess is not None:
            try:
                rio = sess.room_io
                if rio is not None:
                    room = rio.room
            except Exception:
                room = None
        if room is None:
            # Fallback for older SDK shapes
            room = getattr(context, "room", None)
        room_name = getattr(room, "name", None) if room is not None else None

        # 1. Persist pre-transfer transcript snapshot to Supermemory so the
        #    human who picks up has context. Mirrors the vapi_transfer save.
        await save_transfer_context(
            patient_id=self.patient_id,
            caller_phone=self.caller_phone,
            call_id=room_name,
            route=route,
            chat_history_lines=_chat_history_lines(self),
            language=self.dominant_language,
        )

        # 2. Dial the human into the room over SIP. AgentSession has no .api
        #    attribute (despite some doc examples that imply otherwise);
        #    construct a fresh LiveKitAPI client per dial. The auth pulls
        #    LIVEKIT_URL/API_KEY/API_SECRET from env (loaded at module top).
        #    If we don't have the pieces (trunk + number + room), log + still
        #    hand off to InterpreterAgent so the call doesn't blow up.
        if trunk_id and target_number and room_name:
            lk_client = api.LiveKitAPI(
                url=os.environ.get("LIVEKIT_URL"),
                api_key=os.environ.get("LIVEKIT_API_KEY"),
                api_secret=os.environ.get("LIVEKIT_API_SECRET"),
            )
            try:
                await lk_client.sip.create_sip_participant(
                    api.CreateSIPParticipantRequest(
                        room_name=room_name,
                        sip_trunk_id=trunk_id,
                        sip_call_to=target_number,
                        participant_identity=route,  # "nurse" | "billing"
                        wait_until_answered=True,
                    )
                )
                logger.info(
                    "SIP dial to %s (%s) submitted into room %s",
                    route, target_number, room_name,
                )
            except Exception:
                logger.exception(
                    "SIP dial to %s (%s) failed; handing off to interpreter anyway",
                    route,
                    target_number,
                )
            finally:
                try:
                    await lk_client.aclose()
                except Exception:
                    pass
        else:
            logger.warning(
                "Missing SIP config — trunk_id=%s, target=%s, room=%s. "
                "Skipping SIP dial; handing off to InterpreterAgent.",
                bool(trunk_id),
                bool(target_number),
                bool(room_name),
            )

        # 3. Swap to InterpreterAgent, preserving chat history AND the
        #    identifying tags so the end-of-call save (in entrypoint) can
        #    tag the full transcript with the right patient.
        return (
            InterpreterAgent(
                chat_ctx=self.chat_ctx.copy(),
                patient_id=self.patient_id,
                caller_phone=self.caller_phone,
                dominant_language=self.dominant_language,
            ),
            "Connecting you now.",
        )

# ─────────────────────────────────────────────────────────────────────────────
# InterpreterAgent
# ─────────────────────────────────────────────────────────────────────────────

class InterpreterAgent(Agent):
    """Pure interpreter — translates between English and the caller's
    language. No tools, no conversation. Realtime model handles audio
    in + audio out; we pass through with translation-only instructions.

    Carries patient identification tags forward from IntakeAgent so the
    end-of-call save can persist the full conversation under the right
    patient_id."""

    def __init__(
        self,
        chat_ctx: Any | None = None,
        *,
        patient_id: str | None = None,
        caller_phone: str | None = None,
        dominant_language: str | None = None,
    ) -> None:
        try:
            super().__init__(
                instructions=INTERPRETER_SYSTEM_PROMPT,
                chat_ctx=chat_ctx,
            )
        except TypeError:
            super().__init__(instructions=INTERPRETER_SYSTEM_PROMPT)
        self.patient_id = patient_id
        self.caller_phone = caller_phone
        self.dominant_language = dominant_language


# ─────────────────────────────────────────────────────────────────────────────
# Worker entrypoint
# ─────────────────────────────────────────────────────────────────────────────

async def entrypoint(ctx: agents.JobContext) -> None:
    """Per-job entrypoint. One LiveKit room == one call. We start with the
    IntakeAgent; transfer_to_nurse / transfer_to_billing swap in the
    InterpreterAgent inside the same session."""
    await ctx.connect()

    # OPENAI_REALTIME_MODEL / OPENAI_REALTIME_VOICE override the SDK defaults so
    # the live deployment matches what's pinned in .env. Voices available
    # 2026-05: marin, alloy, ballad, coral, echo, sage, shimmer, verse.
    realtime_kwargs: dict[str, Any] = {}
    if os.environ.get("OPENAI_REALTIME_MODEL"):
        realtime_kwargs["model"] = os.environ["OPENAI_REALTIME_MODEL"]
    if os.environ.get("OPENAI_REALTIME_VOICE"):
        realtime_kwargs["voice"] = os.environ["OPENAI_REALTIME_VOICE"]
    session = AgentSession(
        llm=lk_openai.realtime.RealtimeModel(**realtime_kwargs),
    )

    await session.start(
        agent=IntakeAgent(),
        room=ctx.room,
    )

    # Kick off the greeting as a background task — generate_reply's future
    # blocks until the model finishes speaking, and at least on this SDK
    # version that future sometimes never resolves cleanly. Fire-and-forget
    # so the entrypoint doesn't deadlock waiting on it. The system prompt
    # owns the greeting text; we just nudge the model to take the first
    # turn rather than wait for the caller to speak first.
    import asyncio as _asyncio
    _asyncio.create_task(_open_call(session))

    # Register end-of-call save: when the SIP caller (or any participant)
    # disconnects, snapshot the FULL chat_ctx — including the InterpreterAgent
    # turns after handoff — and save it to Supermemory tagged with the
    # patient_id IntakeAgent collected. This is on top of the pre-transfer
    # save (which captures only intake turns); end-of-call captures the
    # whole conversation so the receiving human / dashboard has complete
    # context after the call ends.
    _saved = {"done": False}

    def _on_participant_disconnected(participant):  # rtc.RemoteParticipant
        if _saved["done"]:
            return
        if not (participant.identity or "").startswith("sip_"):
            return  # ignore agent / non-SIP participants
        _saved["done"] = True
        _asyncio.create_task(_save_full_call(session, ctx.room.name if ctx.room else None))

    try:
        ctx.room.on("participant_disconnected", _on_participant_disconnected)
    except Exception:
        logger.exception("could not register participant_disconnected hook")


async def _open_call(session: "AgentSession") -> None:
    try:
        await session.generate_reply(
            instructions="Open the call now with your standard greeting."
        )
    except Exception:
        logger.exception("opening greeting via generate_reply failed")


async def _save_full_call(session: "AgentSession", room_name: str | None) -> None:
    """End-of-call snapshot: pull the current active agent's chat_ctx
    (which after handoff is InterpreterAgent's, holding both the intake
    portion AND the interpreted nurse↔patient portion) and save the
    full transcript to Supermemory."""
    try:
        agent = session.current_agent  # IntakeAgent or InterpreterAgent
    except Exception:
        logger.exception("no current_agent at end-of-call save")
        return

    patient_id = getattr(agent, "patient_id", None)
    caller_phone = getattr(agent, "caller_phone", None)
    language = getattr(agent, "dominant_language", None)
    lines = _chat_history_lines(agent)

    if not lines:
        logger.info("end-of-call: no chat history to save (room=%s)", room_name)
        return

    try:
        await save_transfer_context(
            patient_id=patient_id,
            caller_phone=caller_phone,
            call_id=room_name,
            route="full_call",
            chat_history_lines=lines,
            language=language,
        )
        logger.info(
            "end-of-call: saved %d lines to Supermemory (patient=%s, room=%s)",
            len(lines), patient_id or "unidentified", room_name,
        )
    except Exception:
        logger.exception("end-of-call Supermemory save failed")


if __name__ == "__main__":
    # `dev` runs against the local LiveKit Cloud project and hot-reloads;
    # `start` is for production worker pools. Both subcommands come from
    # livekit.agents.cli.
    agents.cli.run_app(agents.WorkerOptions(entrypoint_fnc=entrypoint))
