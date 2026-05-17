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
from typing import Any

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
- Transfer clinical/urgent calls to the on-call nurse (transfer_to_nurse)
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
- Clinical symptoms, prescription questions, urgent issues, anyone asking
  for a human → transfer_to_nurse
- Invoices, payments, copays, insurance, billing balance → transfer_to_billing
- Scheduling request → check_access(doctor_name) first. If has_grant is
  true, call get_availability(doctor_name) and offer 1-2 specific slots
  in plain language ("Friday at 10 AM or Monday at 2 PM"). When the
  caller agrees, call book_meeting and read back the confirmation.

# Transfer confirmation — MANDATORY
Before you call transfer_to_nurse or transfer_to_billing, ALWAYS say what
you're about to do and wait for a yes. Two-step pattern, no exceptions:
  1) Say: "I'll connect you to a nurse — does that sound okay?"
     (or "to billing", in the caller's language)
  2) WAIT for the caller's response. Only if they agree (yes / sí / 好 /
     okay / sure / please do) do you then call the transfer tool.
If they say no or hesitate, ask what else you can help with instead of
transferring. Do NOT transfer without explicit confirmation.

# After transfer — IMPORTANT
Once you have called transfer_to_nurse or transfer_to_billing, the intake
conversation is OVER. You will be replaced by an interpreter agent. Do
NOT keep talking. The transition message returned by the tool will be
spoken automatically.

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


INTERPRETER_SYSTEM_PROMPT = (
    "You are an interpreter. Translate every utterance between English "
    "and the caller's language. Output only the translation in the "
    "target language. Do not converse, summarize, or add commentary. "
    "Stay silent between speakers."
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
        room_name = getattr(context.room, "name", None) if hasattr(context, "room") else None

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

        # 2. Dial the human into the room over SIP. If we don't have the
        #    pieces required (trunk + number + room), log + still hand off
        #    to InterpreterAgent so the demo doesn't blow up mid-call;
        #    Alison can finish wiring SIP later.
        if trunk_id and target_number and room_name:
            try:
                await context.session.api.sip.create_sip_participant(
                    api.CreateSIPParticipantRequest(
                        room_name=room_name,
                        sip_trunk_id=trunk_id,
                        sip_call_to=target_number,
                        participant_identity=route,  # "nurse" | "billing"
                        wait_until_answered=True,
                    )
                )
            except Exception:
                logger.exception(
                    "SIP dial to %s (%s) failed; handing off to interpreter anyway",
                    route,
                    target_number,
                )
        else:
            logger.warning(
                "Missing SIP config — trunk_id=%s, target=%s, room=%s. "
                "Skipping SIP dial; handing off to InterpreterAgent.",
                bool(trunk_id),
                bool(target_number),
                bool(room_name),
            )

        # 3. Swap to InterpreterAgent, preserving chat history for context.
        return (
            InterpreterAgent(chat_ctx=self.chat_ctx.copy()),
            "Connecting you now.",
        )


# ─────────────────────────────────────────────────────────────────────────────
# InterpreterAgent
# ─────────────────────────────────────────────────────────────────────────────

class InterpreterAgent(Agent):
    """Pure interpreter — translates between English and the caller's
    language. No tools, no conversation. Realtime model handles audio
    in + audio out; we pass through with translation-only instructions."""

    def __init__(self, chat_ctx: Any | None = None) -> None:
        # chat_ctx carries the IntakeAgent's conversation history so the
        # interpreter has context about what was already discussed. The
        # Agent base class accepts a chat_ctx kwarg in the LiveKit Agents
        # SDK (>=1.0). If the local SDK signature differs we fall back
        # to instructions-only and rely on session-level history.
        try:
            super().__init__(
                instructions=INTERPRETER_SYSTEM_PROMPT,
                chat_ctx=chat_ctx,
            )
        except TypeError:
            super().__init__(instructions=INTERPRETER_SYSTEM_PROMPT)


# ─────────────────────────────────────────────────────────────────────────────
# Worker entrypoint
# ─────────────────────────────────────────────────────────────────────────────

async def entrypoint(ctx: agents.JobContext) -> None:
    """Per-job entrypoint. One LiveKit room == one call. We start with the
    IntakeAgent; transfer_to_nurse / transfer_to_billing swap in the
    InterpreterAgent inside the same session."""
    await ctx.connect()

    # OpenAI Realtime — GA model (gpt-realtime), not the -preview variant.
    # voice="alloy" matches the verified-shape note from Alison. Other
    # available voices: marin, ballad, coral, echo, sage, shimmer, verse.
    # Instructions live on the Agent, NOT on the RealtimeModel.
    session = AgentSession(
        llm=lk_openai.realtime.RealtimeModel(voice="alloy"),
    )

    await session.start(
        agent=IntakeAgent(),
        room=ctx.room,
    )

    # Greet the caller in the same trilingual style as the Vapi line.
    # session.say is a higher-level helper that pipes text through the
    # active agent's voice. If unavailable on the installed SDK, the
    # IntakeAgent's system prompt covers the opening so the model will
    # still produce a similar greeting on first user audio.
    try:
        await session.say(FIRST_MESSAGE, allow_interruptions=True)
    except Exception:
        logger.warning(
            "session.say not available on this SDK; relying on agent prompt "
            "to deliver the opening greeting on first interaction"
        )


if __name__ == "__main__":
    # `dev` runs against the local LiveKit Cloud project and hot-reloads;
    # `start` is for production worker pools. Both subcommands come from
    # livekit.agents.cli.
    agents.cli.run_app(agents.WorkerOptions(entrypoint_fnc=entrypoint))
