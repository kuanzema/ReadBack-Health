"""Memory router HTTP contract tests via FastAPI TestClient."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def test_save_and_get_roundtrip(client: TestClient) -> None:
    r = client.post(
        "/api/memory/save",
        json={"patientId": "pt-test", "content": "First memory", "metadata": {"k": "v"}},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["success"] is True
    assert body["id"]

    g = client.get("/api/memory/pt-test")
    assert g.status_code == 200
    data = g.json()
    assert data["patientId"] == "pt-test"
    assert len(data["items"]) == 1
    assert data["items"][0]["content"] == "First memory"


def test_get_unknown_patient_returns_empty_list(client: TestClient) -> None:
    g = client.get("/api/memory/nobody-here")
    assert g.status_code == 200
    assert g.json() == {"patientId": "nobody-here", "items": []}


def test_save_without_metadata_defaults_to_empty(client: TestClient) -> None:
    r = client.post(
        "/api/memory/save", json={"patientId": "pt-test", "content": "no meta"}
    )
    assert r.status_code == 200
    g = client.get("/api/memory/pt-test")
    assert g.json()["items"][0]["metadata"] == {}


def test_semantic_search_finds_matching_memory(client: TestClient) -> None:
    client.post(
        "/api/memory/save",
        json={"patientId": "pt-test", "content": "Patient reports weight gain"},
    )
    client.post(
        "/api/memory/save",
        json={"patientId": "pt-test", "content": "Routine appointment confirmation"},
    )
    r = client.post(
        "/api/memory/pt-test/search",
        json={"query": "weight", "limit": 3},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["query"] == "weight"
    assert len(body["items"]) == 1
    assert "weight" in body["items"][0]["content"].lower()


def test_semantic_search_empty_query_returns_400(client: TestClient) -> None:
    r = client.post("/api/memory/pt-test/search", json={"query": ""})
    assert r.status_code == 400
    assert "non-empty" in r.json()["detail"]


def test_semantic_search_whitespace_query_returns_400(client: TestClient) -> None:
    r = client.post("/api/memory/pt-test/search", json={"query": "   "})
    assert r.status_code == 400


def test_semantic_search_default_limit_is_three(client: TestClient) -> None:
    for i in range(5):
        client.post(
            "/api/memory/save",
            json={"patientId": "pt-test", "content": f"weight memory number {i}"},
        )
    r = client.post("/api/memory/pt-test/search", json={"query": "weight"})
    assert r.status_code == 200
    assert len(r.json()["items"]) == 3
