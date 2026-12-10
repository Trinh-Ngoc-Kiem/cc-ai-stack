from collections.abc import Iterator

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db import get_session
from app.main import create_app


def test_reports_the_database_as_up(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "up"}


def test_answers_503_when_the_database_is_down() -> None:
    def broken() -> Iterator[Session]:
        with Session(create_engine("sqlite:////no/such/directory/app.db")) as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_session] = broken
    response = TestClient(app).get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"status": "error", "database": "down"}
