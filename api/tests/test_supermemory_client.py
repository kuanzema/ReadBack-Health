"""Supermemory client tests — fallback mode + view normalization helpers."""

from __future__ import annotations

import pytest

from app.clients.supermemory import (
    SupermemoryClient,
    _search_hit_to_view,
    _to_memory_view,
)


@pytest.fixture
def client() -> SupermemoryClient:
    return SupermemoryClient()


async def test_save_in_fallback_returns_entry(client: SupermemoryClient) -> None:
    result = await client.save("pt-0001", "Patient prefers morning visits", {"tag": "pref"})
    assert result["patientId"] == "pt-0001"
    assert result["content"] == "Patient prefers morning visits"
    assert result["metadata"] == {"tag": "pref"}
    assert result["id"].startswith("mem_pt-0001_")


async def test_save_and_list_roundtrip(client: SupermemoryClient) -> None:
    await client.save("pt-0001", "first memory")
    await client.save("pt-0001", "second memory")
    await client.save("pt-0002", "different patient")

    items = await client.search_by_patient("pt-0001")
    assert len(items) == 2
    assert {m["content"] for m in items} == {"first memory", "second memory"}

    other = await client.search_by_patient("pt-0002")
    assert len(other) == 1
    assert other[0]["content"] == "different patient"


async def test_search_by_patient_limit(client: SupermemoryClient) -> None:
    for i in range(5):
        await client.save("pt-0001", f"memory {i}")
    items = await client.search_by_patient("pt-0001", limit=3)
    assert len(items) == 3


async def test_search_semantic_matches_substring(client: SupermemoryClient) -> None:
    await client.save("pt-0001", "Patient mentioned weight gain")
    await client.save("pt-0001", "Routine medication refill")
    hits = await client.search_semantic("pt-0001", "weight")
    assert len(hits) == 1
    assert "weight" in hits[0]["content"].lower()


async def test_search_semantic_empty_query_raises(client: SupermemoryClient) -> None:
    with pytest.raises(ValueError, match="non-empty"):
        await client.search_semantic("pt-0001", "")
    with pytest.raises(ValueError, match="non-empty"):
        await client.search_semantic("pt-0001", "   ")


async def test_search_semantic_no_match_returns_empty(client: SupermemoryClient) -> None:
    await client.save("pt-0001", "Patient mentioned weight gain")
    hits = await client.search_semantic("pt-0001", "completely unrelated topic")
    assert hits == []


def test_to_memory_view_normalizes_documents_list_shape() -> None:
    raw = {
        "id": "doc-1",
        "title": "Auto title",
        "summary": "the summary",
        "metadata": {"source": "chart_note"},
        "createdAt": "2026-05-01T00:00:00Z",
        "updatedAt": "2026-05-02T00:00:00Z",
    }
    view = _to_memory_view(raw)
    assert view == {
        "id": "doc-1",
        "title": "Auto title",
        "content": "the summary",
        "metadata": {"source": "chart_note"},
        "createdAt": "2026-05-01T00:00:00Z",
        "updatedAt": "2026-05-02T00:00:00Z",
    }


def test_to_memory_view_falls_back_to_documentId_and_content() -> None:
    raw = {"documentId": "doc-2", "content": "fallback content"}
    view = _to_memory_view(raw)
    assert view["id"] == "doc-2"
    assert view["content"] == "fallback content"
    assert view["metadata"] == {}


def test_search_hit_to_view_pulls_first_chunk() -> None:
    hit = {
        "documentId": "doc-1",
        "title": "Hit title",
        "score": 0.73,
        "chunks": [{"content": "first chunk content"}, {"content": "second"}],
        "metadata": {"x": 1},
        "createdAt": "2026-05-01T00:00:00Z",
        "updatedAt": None,
    }
    view = _search_hit_to_view(hit)
    assert view["id"] == "doc-1"
    assert view["content"] == "first chunk content"
    assert view["score"] == 0.73
    assert view["metadata"] == {"x": 1}


def test_search_hit_to_view_no_chunks_returns_empty_content() -> None:
    hit = {"documentId": "doc-1", "title": "t", "score": 0.5, "chunks": []}
    view = _search_hit_to_view(hit)
    assert view["content"] == ""
