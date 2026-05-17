from fastapi import APIRouter

router = APIRouter(prefix="/api/call-tasks", tags=["call-tasks"])


@router.get("")
def list_call_tasks() -> dict:
    """Return today's patient call queue. Stubbed for Phase 0."""
    return {"tasks": []}
