from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app

EXPO_WEB = "http://localhost:8081"


@pytest.fixture(autouse=True)
def fresh_settings() -> Iterator[None]:
    yield
    get_settings.cache_clear()


def preflight(monkeypatch: pytest.MonkeyPatch, setting: str, origin: str) -> str | None:
    monkeypatch.setenv("CORS_ORIGINS", setting)
    get_settings.cache_clear()
    response = TestClient(create_app()).options(
        "/api/items", headers={"Origin": origin, "Access-Control-Request-Method": "POST"}
    )
    return response.headers.get("access-control-allow-origin")


@pytest.mark.parametrize("setting", ["", "*"])
def test_sends_no_header(monkeypatch: pytest.MonkeyPatch, setting: str) -> None:
    assert preflight(monkeypatch, setting, EXPO_WEB) is None


def test_allows_a_listed_origin(monkeypatch: pytest.MonkeyPatch) -> None:
    setting = f"https://example.com, {EXPO_WEB}/"
    assert preflight(monkeypatch, setting, EXPO_WEB) == EXPO_WEB


def test_does_not_allow_any_other_origin(monkeypatch: pytest.MonkeyPatch) -> None:
    assert preflight(monkeypatch, EXPO_WEB, "https://evil.example") is None
