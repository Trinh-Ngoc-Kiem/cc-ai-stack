from datetime import UTC, datetime, timedelta

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from fastapi.testclient import TestClient

from app.db import get_engine
from app.models import Base


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok", "database": "up"}


def test_creates_and_lists_an_item(client: TestClient) -> None:
    assert client.post("/api/items", json={"title": "  first  "}).status_code == 201
    items = client.get("/api/items").json()
    assert [item["title"] for item in items] == ["first"]
    created = datetime.fromisoformat(items[0]["createdAt"])
    assert abs(datetime.now(UTC) - created) < timedelta(minutes=1)


def test_rejects_invalid_input(client: TestClient) -> None:
    for body in ({}, {"title": "   "}, {"title": "x" * 201}):
        assert client.post("/api/items", json=body).status_code == 400


def test_the_migrations_match_the_models(client: TestClient) -> None:
    # Otherwise the next "alembic revision --autogenerate" carries a change nobody made.
    with get_engine().connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []
