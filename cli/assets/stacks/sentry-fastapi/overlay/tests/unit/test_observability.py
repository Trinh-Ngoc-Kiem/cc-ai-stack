from collections.abc import Iterator

import pytest
import sentry_sdk
from fastapi.testclient import TestClient
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from app import observability
from app.main import create_app

DSN = "https://publickey@sentry.invalid/1"


class Capture(Transport):
    def __init__(self) -> None:
        super().__init__()
        self.events: list[str] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        self.events += [str(item.payload.json) for item in envelope.items if item.type == "event"]


@pytest.fixture
def transport() -> Iterator[Capture]:
    yield Capture()
    sentry_sdk.get_client().close()
    sentry_sdk.get_global_scope().set_client(None)


def test_c_sen_01_stays_off_while_the_dsn_is_empty(transport: Capture) -> None:
    assert observability.init("", transport=transport) is False
    assert not sentry_sdk.get_client().is_active()


def test_c_sen_02_sends_an_unhandled_error_once_without_printing_the_dsn(
    transport: Capture, capsys: pytest.CaptureFixture[str], caplog: pytest.LogCaptureFixture
) -> None:
    assert observability.init(DSN, transport=transport) is True
    app = create_app()

    @app.get("/boom")
    def boom() -> None:
        # What the SQL and HTTP integrations would record on the way to an error.
        sentry_sdk.add_breadcrumb(message="-".join(["private", "note"]))
        raise RuntimeError("test error")

    # Joined at run time: the source lines around the error are sent with it.
    cookie = "=".join(["session", "private"])
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/boom", headers={"cookie": cookie})
    sentry_sdk.flush()

    assert response.status_code == 500
    assert len(transport.events) == 1
    assert "test error" in transport.events[0]
    assert cookie not in transport.events[0]
    assert "private-note" not in transport.events[0]
    output = capsys.readouterr()
    assert "publickey" not in output.out + output.err + caplog.text
