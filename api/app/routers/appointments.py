from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/api/appointments", tags=["appointments"])


class BookAppointmentRequest(BaseModel):
    patientId: str
    slotId: str
    reason: str | None = None


@router.post("/book")
def book_appointment(req: BookAppointmentRequest) -> dict:
    """Book an appointment slot. Stubbed for Phase 0."""
    return {"success": True, "appointmentId": "stub"}
