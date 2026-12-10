from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from app.config import get_settings


def sqlalchemy_url(url: str) -> str:
    """DATABASE_URL stays in the common postgresql:// form; the driver is added here."""
    scheme, separator, rest = url.partition("://")
    return f"postgresql+psycopg{separator}{rest}" if scheme in ("postgresql", "postgres") else url


@lru_cache
def get_engine() -> Engine:
    return create_engine(
        sqlalchemy_url(get_settings().database_url),
        pool_pre_ping=True,
        # now() fills a column without time zone, so the session has to be in UTC.
        connect_args={"connect_timeout": 3, "options": "-c timezone=utc"},
    )


def get_session() -> Iterator[Session]:
    with Session(get_engine(), expire_on_commit=False) as session:
        yield session
