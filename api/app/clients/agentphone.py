"""
AgentPhone client wrapper.

AgentPhone provisions phone numbers tied to AI agent personas — we use it for
the actual outbound clinic call. The hosted-mode agent runs the LLM
conversation; our backend sends per-call context via `variables` and receives
webhook events for state changes.

Endpoints used (v1):
- POST /v1/calls            place an outbound call
- POST /v1/calls/{id}/end   terminate a live call
- GET  /v1/calls/{id}       fetch call state
- GET  /v1/calls/{id}/transcript    full transcript when call ends
- POST /v1/messages         send SMS

One-time setup (manual, outside the app):
  1. Create an agent with voiceMode="hosted", systemPrompt set to the PRD's
     scheduling-copilot prompt. Save the agent ID as AGENTPHONE_AGENT_ID.
  2. Provision a clinic number; attach it to the agent. Save the resulting
     number id as AGENTPHONE_FROM_NUMBER_ID.

Demo modes (same pattern as SupermemoryClient):
- live      : real HTTP calls
- hybrid    : live if AGENTPHONE_API_KEY + AGENTPHONE_AGENT_ID set, else simulate
- fallback  : always simulate

Simulation: returns a stable "sim-<uuid>" call id and stores call state in an
in-memory dict. The frontend's TranscriptPanel can replay the patient's
historical dialogue on a timer to make the demo feel live.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


@dataclass
class SimulatedCall:
    id: str
    agent_id: str
    to_number: str
    status: str = "calling"  # calling | in_progress | ended
    variables: dict[str, Any] = field(default_factory=dict)


_SIMULATED_CALLS: dict[str, SimulatedCall] = {}


# AgentPhone responses may use different field-name conventions across endpoints
# (camelCase for /calls, snake_case for /messages per the OpenAPI spec) and the
# field for the call id has been observed as "id", "callId", or "call_id" in
# similar Twilio-backed APIs. Be liberal in what we accept.
_CALL_ID_FIELDS = ("id", "callId", "call_id")
_CALL_STATUS_MAP = {
    "queued": "calling",
    "ringing": "calling",
    "initiated": "calling",
    "calling": "calling",
    "in-progress": "in_progress",
    "in_progress": "in_progress",
    "answered": "in_progress",
    "active": "in_progress",
    "completed": "ended",
    "ended": "ended",
    "no-answer": "ended",
    "canceled": "ended",
    "cancelled": "ended",
    "failed": "failed",
}


def _extract_call_id(data: dict[str, Any]) -> str | None:
    for k in _CALL_ID_FIELDS:
        v = data.get(k)
        if v:
            return str(v)
    return None


def _normalize_call_status(raw: str | None) -> str:
    if not raw:
        return "calling"
    return _CALL_STATUS_MAP.get(raw.lower(), raw)


class AgentPhoneClient:
    def __init__(
        self,
        api_key: str | None = None,
        agent_id: str | None = None,
        from_number_id: str | None = None,
        base_url: str = "https://api.agentphone.ai/v1",
    ) -> None:
        self.api_key = api_key or settings.agentphone_api_key
        self.agent_id = agent_id or settings.agentphone_agent_id
        self.from_number_id = from_number_id or settings.agentphone_from_number_id
        self.base_url = base_url.rstrip("/")
        # Falls back to simulation unless we have both an API key AND an
        # agent id — calling AgentPhone without a configured agent is useless.
        self._use_fallback = (
            settings.demo_mode == "fallback"
            or not self.api_key
            or not self.agent_id
        )

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.api_key}"}

    # ------------------------------------------------------------------ calls

    async def place_call(
        self,
        to_number: str,
        variables: dict[str, Any] | None = None,
        initial_greeting: str | None = None,
        system_prompt: str | None = None,
    ) -> dict[str, Any]:
        """Start an outbound call to a patient. Returns at minimum {id, status}."""
        if self._use_fallback:
            call_id = f"sim-{uuid.uuid4().hex[:12]}"
            sim = SimulatedCall(
                id=call_id,
                agent_id=self.agent_id or "sim-agent",
                to_number=to_number,
                variables=variables or {},
            )
            _SIMULATED_CALLS[call_id] = sim
            return {"id": call_id, "status": "calling", "simulated": True}

        body: dict[str, Any] = {
            "agentId": self.agent_id,
            "toNumber": to_number,
        }
        if self.from_number_id:
            body["fromNumberId"] = self.from_number_id
        if initial_greeting:
            body["initialGreeting"] = initial_greeting
        if system_prompt:
            body["systemPrompt"] = system_prompt
        if variables:
            body["variables"] = variables

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(f"{self.base_url}/calls", headers=self._headers(), json=body)
            resp.raise_for_status()
            data = resp.json() if resp.content else {}
            # Spread data first, then overwrite with normalized id+status so the
            # frontend gets stable field names regardless of upstream naming.
            return {
                **data,
                "id": _extract_call_id(data),
                "status": _normalize_call_status(data.get("status")),
            }

    async def end_call(self, call_id: str) -> dict[str, Any]:
        """Terminate a live call."""
        if self._use_fallback:
            sim = _SIMULATED_CALLS.get(call_id)
            if sim:
                sim.status = "ended"
            return {"id": call_id, "status": "ended", "simulated": True}

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(
                f"{self.base_url}/calls/{call_id}/end", headers=self._headers()
            )
            resp.raise_for_status()
            return resp.json()

    async def get_call(self, call_id: str) -> dict[str, Any]:
        """Fetch current state of a call."""
        if self._use_fallback:
            sim = _SIMULATED_CALLS.get(call_id)
            if not sim:
                return {"id": call_id, "status": "unknown"}
            return {
                "id": sim.id,
                "status": sim.status,
                "agentId": sim.agent_id,
                "toNumber": sim.to_number,
                "simulated": True,
            }

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(f"{self.base_url}/calls/{call_id}", headers=self._headers())
            resp.raise_for_status()
            data = resp.json() if resp.content else {}
            return {**data, "status": _normalize_call_status(data.get("status"))}

    async def get_transcript(self, call_id: str) -> dict[str, Any]:
        """Fetch the final transcript for an ended call."""
        if self._use_fallback:
            return {"id": call_id, "transcript": [], "simulated": True}

        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            resp = await client.get(
                f"{self.base_url}/calls/{call_id}/transcript", headers=self._headers()
            )
            resp.raise_for_status()
            return resp.json()

    # ---------------------------------------------------------------- messages

    async def send_sms(self, to_number: str, body: str) -> dict[str, Any]:
        """Send an SMS via the agent's number. Note: this endpoint uses snake_case
        per the AgentPhone OpenAPI spec, unlike the camelCase /calls endpoint."""
        if self._use_fallback:
            return {
                "id": f"sim-msg-{uuid.uuid4().hex[:12]}",
                "status": "sent",
                "channel": "sms",
                "to_number": to_number,
                "simulated": True,
            }

        payload: dict[str, Any] = {
            "agent_id": self.agent_id,
            "to_number": to_number,
            "body": body,
        }
        if self.from_number_id:
            payload["number_id"] = self.from_number_id

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(
                f"{self.base_url}/messages", headers=self._headers(), json=payload
            )
            resp.raise_for_status()
            return resp.json()
