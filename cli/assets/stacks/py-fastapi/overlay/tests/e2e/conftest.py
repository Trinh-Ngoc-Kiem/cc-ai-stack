"""e2e tests delete data, so they only ever run against a database whose name ends with "_test"."""

import os
from collections.abc import Iterator
from urllib.parse import urlsplit

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import get_settings
from app.db import get_engine
from app.main import create_app


@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    url = get_settings().database_url_test
    if not url or not urlsplit(url).path.endswith("_test"):
        message = 'DATABASE_URL_TEST must point to a database whose name ends with "_test"'
        raise RuntimeError(message)
    os.environ["DATABASE_URL"] = url
    get_settings.cache_clear()
    get_engine.cache_clear()
    command.upgrade(Config("alembic.ini"), "head")
    with get_engine().begin() as connection:
        connection.execute(text('TRUNCATE "Item"'))
    with TestClient(create_app()) as test_client:
        yield test_client
    get_engine().dispose()
