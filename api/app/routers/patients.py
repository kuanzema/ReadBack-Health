from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/patients", tags=["patients"])


@router.get("/{patient_id}/workbench-context")
def get_workbench_context(patient_id: str) -> dict:
    """Return patient profile + memory + policy + available slots. Stubbed for Phase 0."""
    raise HTTPException(status_code=501, detail="Not implemented")
