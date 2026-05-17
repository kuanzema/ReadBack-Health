"""
Vapi webhook handlers for the multilingual existing-patient call line.

Two endpoints, both POST:
  /vapi/server                 - lifecycle events (assistant-request,
                                  end-of-call-report, status-update, ...)
  /vapi/llm/chat/completions   - per-turn LLM responses (OpenAI
                                  ChatCompletion-compatible). Configured
                                  as the assistant's custom-LLM URL.

Flow:
  1. Phone rings -> Vapi POSTs `assistant-request` to /vapi/server
  2. We return an assistant config: multilingual transcriber, ElevenLabs
     multilingual voice, custom-LLM pointing at /vapi/llm, transferCall
     tool with one destination per configured route (nurse, billing)
  3. Vapi runs the call with that config
  4. Each user utterance -> POST /vapi/llm/chat/completions
  5. We detect the language with Gemini, translate the canned reply,
     and either send a normal response OR a transferCall tool_call
     pointing at the destination that matches the caller's intent
  6. End of call -> /vapi/server gets end-of-call-report (Phase 2 will
     summarize and save to Supermemory here)

Intent classification is intentionally dumb in v1: keyword matching
across the English translation AND the original-language transcript,
split into a billing bucket and a nurse/clinical bucket. Replace with
a Gemini-based classifier when the demo needs to be smarter than
"patient said 'invoice'".

Unverified-against-real-traffic notes (sanity-check when first call lands):
  - Assistant-request response shape is {"assistant": {...}}; some Vapi
    versions accept top-level {...}. If Vapi rejects our response, flip
    the wrapper.
  - transferCall tool_call format follows OpenAI tool_calls + Vapi's
    documented `transferCall` function name. If Vapi expects a different
    shape (e.g., a top-level `transferDestination` directive on the
    response), tweak _transfer_tool_call.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from typing import Any

from fastapi import APIRouter, Request

from app.clients.gemini import GeminiClient
from app.clients.supermemory import SupermemoryClient
from app.config import settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/vapi", tags=["vapi"])


SYSTEM_PROMPT = (
    "You are a clinical phone assistant for ReadBack-Health, a multilingual "
    "clinic intake line. Be brief, warm, and clinically appropriate. Always "
    "reply in the same language the caller speaks. Route the caller to the "
    "right team: clinical questions (symptoms, prescriptions, urgent issues, "
    "or anyone asking for a human) go to the nurse line; questions about "
    "invoices, payments, or insurance go to the billing team."
)

CANNED_REPLY_EN = (
    "Thank you for calling the clinic. A nurse will be with you shortly. "
    "Can you tell me what you'd like to discuss today?"
)

TRANSFER_MESSAGES_EN: dict[str, str] = {
    "nurse": "I'll connect you to a nurse now. One moment, please.",
    "billing": "I'll connect you to our billing team now. One moment, please.",
}


# Soft-detection intent keywords. Multilingual lists are a safety net for
# when Gemini's translation drops the signal word; we check the source
# transcript too. Billing is checked first because its words are more
# specific; generic "human/operator" falls through to nurse since this is
# a clinical line.
_BILLING_TOKENS = (
    # English
    "bill", "billing", "invoice", "payment", "pay", "insurance",
    "copay", "co-pay", "charge", "cost", "refund", "balance",
    # Mandarin
    "账单", "付款", "保险", "收费", "费用", "账户", "报销",
    # Spanish
    "factura", "pago", "pagar", "seguro", "cobro", "costo", "reembolso",
)

_NURSE_TOKENS = (
    # English
    "nurse", "doctor", "medical", "prescription", "symptom",
    "sick", "pain", "emergency", "urgent",
    "operator", "human", "person", "speak to someone",
    # Mandarin
    "护士", "医生", "人工", "急诊", "紧急", "真人", "转接",
    "症状", "处方", "痛",
    # Spanish
    "enfermera", "enfermero", "doctora", "médico", "medico",
    "emergencia", "urgente", "humano", "persona", "operador",
    "síntoma", "receta", "dolor",
)


def _classify_intent(*texts: str) -> str | None:
    """Return 'billing', 'nurse', or None for the detected route."""
    blob = " ".join(t for t in texts if t).lower()
    if any(tok.lower() in blob for tok in _BILLING_TOKENS):
        return "billing"
    if any(tok.lower() in blob for tok in _NURSE_TOKENS):
        return "nurse"
    return None


def _destination_number(intent: str) -> str | None:
    if intent == "billing":
        return settings.vapi_billing_number
    if intent == "nurse":
        return settings.vapi_nurse_number
    return None


def _assistant_config() -> dict[str, Any]:
    """Assistant JSON returned for `assistant-request` events. In future,
    branch on caller phone to pull patient context from Supermemory and
    inject it into the system prompt."""
    base = settings.vapi_public_base_url or "http://localhost:8000"
    custom_llm_url = f"{base.rstrip('/')}/vapi/llm"

    cfg: dict[str, Any] = {
        "firstMessage": (
            "Hello — 您好 — Hola. You've reached the clinic. "
            "How can we help you today?"
        ),
        "transcriber": {
            "provider": settings.vapi_transcriber_provider,
            "model": settings.vapi_transcriber_model,
            "language": settings.vapi_transcriber_language,
        },
        "voice": {
            "provider": "11labs",
            "voiceId": settings.vapi_voice_id,
            "model": settings.vapi_voice_model,
        },
        "model": {
            "provider": "custom-llm",
            "model": "readback-health-gemini",
            "url": custom_llm_url,
            "messages": [{"role": "system", "content": SYSTEM_PROMPT}],
        },
    }

    destinations: list[dict[str, Any]] = []
    if settings.vapi_nurse_number:
        destinations.append({
            "type": "number",
            "number": settings.vapi_nurse_number,
            "message": "Transferring you to a nurse now.",
        })
    if settings.vapi_billing_number:
        destinations.append({
            "type": "number",
            "number": settings.vapi_billing_number,
            "message": "Transferring you to our billing team now.",
        })

    if destinations:
        cfg["tools"] = [{"type": "transferCall", "destinations": destinations}]

    return cfg


@router.post("/server")
async def vapi_server(request: Request) -> dict[str, Any]:
    body = await request.json()
    # Vapi wraps server events under a "message" key in current docs;
    # accept both shapes defensively.
    message = body.get("message") or body
    event_type = message.get("type")

    logger.info("Vapi server event: type=%s", event_type)

    if event_type == "assistant-request":
        return {"assistant": _assistant_config()}

    if event_type == "end-of-call-report":
        # Phase 2: summarize transcript and write to Supermemory tagged
        # with the patient. For now just log.
        transcript = message.get("transcript")
        summary = message.get("summary")
        logger.info("Call ended. summary=%r", summary)
        if transcript:
            logger.info("Transcript (first 300 chars): %s", str(transcript)[:300])
        return {}

    return {}


def _chat_completion(
    content: str = "",
    tool_calls: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """OpenAI-compatible ChatCompletion non-streaming response."""
    msg: dict[str, Any] = {"role": "assistant", "content": content}
    finish = "stop"
    if tool_calls:
        msg["tool_calls"] = tool_calls
        finish = "tool_calls"

    return {
        "id": f"chatcmpl-{uuid.uuid4().hex[:24]}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": "readback-health-gemini",
        "choices": [{"index": 0, "message": msg, "finish_reason": finish}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


def _transfer_tool_call(destination_number: str) -> dict[str, Any]:
    """Build the tool_call payload that triggers Vapi's transferCall."""
    return {
        "id": f"call_{uuid.uuid4().hex[:24]}",
        "type": "function",
        "function": {
            "name": "transferCall",
            "arguments": json.dumps({"destination": destination_number}),
        },
    }


def _extract_caller_phone(body: dict[str, Any]) -> str | None:
    """Pull the caller phone out of Vapi's custom-LLM request body.
    Vapi tucks call metadata in different places across docs versions,
    so try the common shapes."""
    call = body.get("call") or {}
    customer = call.get("customer") or body.get("customer") or {}
    for key in ("number", "phoneNumber", "phone", "from", "callerNumber"):
        v = customer.get(key) or call.get(key) or body.get(key)
        if v:
            return str(v)
    return None


def _extract_call_id(body: dict[str, Any]) -> str | None:
    call = body.get("call") or {}
    for key in ("id", "callId"):
        v = call.get(key) or body.get(key)
        if v:
            return str(v)
    return None


async def _save_transfer_context(
    messages: list[dict[str, Any]],
    body: dict[str, Any],
    route: str,
) -> None:
    """When the agent is about to transfer the caller to a human, push the
    whole conversation-so-far to Supermemory. Supermemory's own extraction
    layer turns the dialogue into atomic facts; the dashboard reads them
    when the receiving nurse / billing person picks up the line.

    Tag scheme: containerTag = `patient:<caller-phone>` (we don't yet have
    a phone -> patient.id mapping in the API; the dashboard can do that
    join when it renders). Metadata carries the callId and route so the
    dashboard can filter to just this transfer's context."""
    caller_phone = _extract_caller_phone(body) or "unknown"
    call_id = _extract_call_id(body) or "no-call-id"

    # Render the conversation as plain dialogue. Skip the system prompt
    # (Supermemory shouldn't index our internal instructions) and any
    # tool-call scaffolding.
    lines: list[str] = []
    for m in messages:
        role = m.get("role")
        content = (m.get("content") or "").strip()
        if not content or role == "system":
            continue
        speaker = "Caller" if role == "user" else "Agent"
        lines.append(f"{speaker}: {content}")

    if not lines:
        logger.info("No conversation content to save for transfer (callId=%s)", call_id)
        return

    convo_text = "\n".join(lines)
    sm = SupermemoryClient()
    await sm.save(
        patient_id=caller_phone,
        content=convo_text,
        metadata={
            "source": "vapi_transfer",
            "callId": call_id,
            "route": route,
            "callerPhone": caller_phone,
            "savedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        },
    )
    logger.info(
        "Saved transfer context to Supermemory (caller=%s, callId=%s, route=%s, lines=%d)",
        caller_phone,
        call_id,
        route,
        len(lines),
    )


@router.post("/llm/chat/completions")
async def vapi_custom_llm(request: Request) -> dict[str, Any]:
    body = await request.json()
    messages = body.get("messages", [])

    user_text = ""
    for m in reversed(messages):
        if m.get("role") == "user":
            user_text = (m.get("content") or "").strip()
            break

    if not user_text:
        return _chat_completion(content="I'm sorry, could you repeat that?")

    gemini = GeminiClient()
    try:
        patient_lang, patient_english = await gemini.detect_and_translate(user_text)
    except Exception:
        logger.exception("Gemini detect_and_translate failed; defaulting to en")
        patient_lang, patient_english = ("en", user_text)

    logger.info("Patient (%s): %s", patient_lang, user_text)
    if patient_lang != "en":
        logger.info("Patient (en):    %s", patient_english)

    # Routing: classify intent and emit a transferCall tool_call to the
    # matching destination. We speak a short transfer message in the
    # patient's language so they aren't surprised by the line going quiet.
    intent = _classify_intent(user_text, patient_english)
    if intent:
        target_number = _destination_number(intent)
        if not target_number:
            logger.warning(
                "Intent=%s detected but VAPI_%s_NUMBER not set",
                intent,
                intent.upper(),
            )
        else:
            logger.info(
                "Routing intent=%s (%s) to %s",
                intent,
                patient_lang,
                target_number,
            )

            message_en = TRANSFER_MESSAGES_EN[intent]
            if patient_lang == "en":
                spoken = message_en
            else:
                try:
                    spoken = await gemini.translate(
                        message_en, target=patient_lang, source="en"
                    )
                except Exception:
                    spoken = message_en

            # Push the conversation-so-far to Supermemory so the receiving
            # human has context. Best-effort: don't block the transfer if
            # Supermemory is down.
            try:
                await _save_transfer_context(messages, body, intent)
            except Exception:
                logger.exception("Saving transfer context to Supermemory failed")

            return _chat_completion(
                content=spoken,
                tool_calls=[_transfer_tool_call(target_number)],
            )

    # Standard reply: canned English ack, translated to caller's language.
    if patient_lang == "en":
        return _chat_completion(content=CANNED_REPLY_EN)

    try:
        reply = await gemini.translate(CANNED_REPLY_EN, target=patient_lang, source="en")
    except Exception:
        logger.exception("Reply translation en -> %s failed", patient_lang)
        reply = CANNED_REPLY_EN

    return _chat_completion(content=reply)
