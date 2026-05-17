from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/api/followups", tags=["followups"])


class SendFollowupRequest(BaseModel):
    patientId: str
    callSessionId: str | None = None
    appointmentId: str | None = None
    channels: list[str] = ["sms", "email"]


@router.post("/send")
def send_followups(req: SendFollowupRequest) -> dict:
    """Send SMS/email follow-ups. Stubbed for Phase 0."""
    return {
        "success": True,
        "results": [{"channel": ch, "status": "pending"} for ch in req.channels],
    }
