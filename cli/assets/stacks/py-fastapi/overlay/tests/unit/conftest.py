"""Unit tests run against an in-memory database, so they need no server."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import get_session
from app.main import create_app
from app.models import Base


@pytest.fixture
def client() -> Iterator[TestClient]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)

    def session() -> Iterator[Session]:
        with Session(engine, expire_on_commit=False) as current:
            yield current

    app = create_app()
    app.dependency_overrides[get_session] = session
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()
