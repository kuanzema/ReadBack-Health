from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.clients.supermemory import SupermemoryClient

router = APIRouter(prefix="/api/memory", tags=["memory"])


class SaveMemoryRequest(BaseModel):
    patientId: str
    content: str
    metadata: dict | None = None


class SearchMemoryRequest(BaseModel):
    query: str
    limit: int = 3


@router.get("/{patient_id}")
async def get_memory(patient_id: str) -> dict:
    """Retrieve all Supermemory entries for a patient (recall card)."""
    client = SupermemoryClient()
    items = await client.search_by_patient(patient_id)
    return {"patientId": patient_id, "items": items}


@router.post("/{patient_id}/search")
async def search_memory(patient_id: str, req: SearchMemoryRequest) -> dict:
    """Semantic search scoped to one patient — for surfacing relevant context
    during a live call based on what the patient is saying."""
    query = req.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="query must be non-empty")
    client = SupermemoryClient()
    items = await client.search_semantic(patient_id, query, limit=req.limit)
    return {"patientId": patient_id, "query": query, "items": items}


@router.post("/save")
async def save_memory(req: SaveMemoryRequest) -> dict:
    """Save a memory entry for a patient."""
    client = SupermemoryClient()
    result = await client.save(
        patient_id=req.patientId,
        content=req.content,
        metadata=req.metadata or {},
    )
    return {"success": True, "id": result.get("id")}
