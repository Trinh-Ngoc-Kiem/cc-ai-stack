import pytest
from fastapi.testclient import TestClient


def test_creates_trimmed_items_and_lists_newest_first(client: TestClient) -> None:
    created = client.post("/api/items", json={"title": "  first  "})
    assert created.status_code == 201
    assert created.json()["title"] == "first"
    # UTC with an offset, or a browser would read it as local time.
    assert created.json()["createdAt"].endswith("Z")
    client.post("/api/items", json={"title": "x" * 200})
    assert [item["title"] for item in client.get("/api/items").json()] == ["x" * 200, "first"]


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"title": ""},
        {"title": "   "},
        {"title": 7},
        {"title": None},
        {"title": "x" * 201},
        # PostgreSQL cannot store NUL, so it must be refused before the insert.
        {"title": "a\x00b"},
        {"title": "ok", "extra": 1},
    ],
)
def test_rejects_invalid_input_with_400(client: TestClient, body: dict[str, object]) -> None:
    response = client.post("/api/items", json=body)
    assert response.status_code == 400
    assert response.json()["error"] == "Bad Request"
    assert client.get("/api/items").json() == []


def test_rejects_a_body_that_is_not_json(client: TestClient) -> None:
    response = client.post("/api/items", content="{", headers={"content-type": "application/json"})
    assert response.status_code == 400


def test_documents_the_api(client: TestClient) -> None:
    spec = client.get("/api/openapi.json").json()
    # Invalid input answers 400, so the schema must not promise FastAPI's default 422.
    responses = spec["paths"]["/api/items"]["post"]["responses"]
    assert sorted(responses) == ["201", "400"]
    assert "HTTPValidationError" not in spec["components"]["schemas"]
    assert client.get("/api/docs").status_code == 200
