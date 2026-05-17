"""
Supermemory client wrapper.

Stores and retrieves patient memory for the workbench. Each memory entry is
tagged with a patientId via containerTags so we can recall a patient's history
when staff opens their profile.

Endpoints used (v3):
- POST /v3/documents       create a memory
- POST /v3/documents/list  list memories filtered by containerTags
- POST /v3/search          semantic search (requires non-empty query)

Demo modes:
- live      : real HTTP calls to Supermemory
- hybrid    : real calls if SUPERMEMORY_API_KEY is set, else in-memory fallback
- fallback  : in-memory only, no network calls
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


_FALLBACK_STORE: dict[str, list[dict[str, Any]]] = {}


class SupermemoryClient:
    def __init__(self, api_key: str | None = None, base_url: str | None = None) -> None:
        self.api_key = api_key or settings.supermemory_api_key
        self.base_url = (base_url or settings.supermemory_base_url).rstrip("/")
        self._use_fallback = settings.demo_mode == "fallback" or not self.api_key

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.api_key}"}

    async def save(
        self,
        patient_id: str,
        content: str,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if self._use_fallback:
            entry = {
                "id": f"mem_{patient_id}_{len(_FALLBACK_STORE.get(patient_id, []))}",
                "patientId": patient_id,
                "content": content,
                "metadata": metadata or {},
            }
            _FALLBACK_STORE.setdefault(patient_id, []).append(entry)
            return entry

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(
                f"{self.base_url}/v3/documents",
                headers=self._headers(),
                json={
                    "content": content,
                    "containerTags": [f"patient:{patient_id}"],
                    "metadata": metadata or {},
                },
            )
            resp.raise_for_status()
            return resp.json()

    async def search_by_patient(self, patient_id: str, limit: int = 10) -> list[dict[str, Any]]:
        """List all memories tagged with this patient. Use this for the recall card."""
        if self._use_fallback:
            return [_to_memory_view(m) for m in _FALLBACK_STORE.get(patient_id, [])[:limit]]

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(
                f"{self.base_url}/v3/documents/list",
                headers=self._headers(),
                json={
                    "containerTags": [f"patient:{patient_id}"],
                    "limit": limit,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return [_to_memory_view(m) for m in data.get("memories", [])]

    async def search_semantic(
        self,
        patient_id: str,
        query: str,
        limit: int = 5,
    ) -> list[dict[str, Any]]:
        """Semantic search scoped to one patient — surface relevant memory by topic."""
        if not query.strip():
            raise ValueError("query must be non-empty for semantic search")

        if self._use_fallback:
            store = _FALLBACK_STORE.get(patient_id, [])
            hits = [m for m in store if query.lower() in m.get("content", "").lower()]
            return [_to_memory_view(m) for m in hits[:limit]]

        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.post(
                f"{self.base_url}/v3/search",
                headers=self._headers(),
                json={
                    "q": query,
                    "containerTags": [f"patient:{patient_id}"],
                    "limit": limit,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return [_search_hit_to_view(r) for r in data.get("results", [])]


def _to_memory_view(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize a /documents/list memory (or a fallback entry) into the
    shape the MemoryCard renders."""
    return {
        "id": raw.get("id") or raw.get("documentId"),
        "title": raw.get("title"),
        "content": raw.get("summary") or raw.get("content", ""),
        "metadata": raw.get("metadata") or {},
        "createdAt": raw.get("createdAt"),
        "updatedAt": raw.get("updatedAt"),
    }


def _search_hit_to_view(hit: dict[str, Any]) -> dict[str, Any]:
    """Normalize a /search result hit into the same shape."""
    chunks = hit.get("chunks") or []
    content = chunks[0].get("content") if chunks else ""
    return {
        "id": hit.get("documentId"),
        "title": hit.get("title"),
        "content": content,
        "score": hit.get("score"),
        "metadata": hit.get("metadata") or {},
        "createdAt": hit.get("createdAt"),
        "updatedAt": hit.get("updatedAt"),
    }
