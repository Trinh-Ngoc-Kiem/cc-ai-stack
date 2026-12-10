"""Error reporting. An empty SENTRY_DSN leaves it off."""

from typing import Any

import sentry_sdk
from pydantic_settings import BaseSettings

from app.config import Settings


class SentrySettings(BaseSettings):
    model_config = Settings.model_config

    sentry_dsn: str = ""


def init(dsn: str | None = None, **options: Any) -> bool:
    """Starts Sentry and says whether it did. Sent: the error with its message and the stack."""
    dsn = SentrySettings().sentry_dsn if dsn is None else dsn
    if not dsn:
        return False
    privacy: dict[str, Any] = {
        # Breadcrumbs would carry queries, URLs and the like.
        "max_breadcrumbs": 0,
        "data_collection": {
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}, "response": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "stack_frame_variables": False,
            "database_query_data": False,
        },
    }
    sentry_sdk.init(dsn=dsn, **privacy, **options)
    return True
