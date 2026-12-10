import pytest

from app.config import get_settings
from app.db import get_engine, get_session, sqlalchemy_url


@pytest.mark.parametrize("scheme", ["postgresql", "postgres"])
def test_uses_the_psycopg_driver(scheme: str) -> None:
    assert sqlalchemy_url(f"{scheme}://u:p@db:5432/app") == "postgresql+psycopg://u:p@db:5432/app"


def test_builds_the_session_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@example.invalid:5432/app")
    get_settings.cache_clear()
    get_engine.cache_clear()
    sessions = get_session()
    # Opening a session does not connect yet.
    assert next(sessions).get_bind().url.host == "example.invalid"
    sessions.close()
    get_settings.cache_clear()
    get_engine.cache_clear()
