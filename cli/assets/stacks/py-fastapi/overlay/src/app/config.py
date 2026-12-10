from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Reads the repository's .env for local runs. Real environment variables take precedence."""

    model_config = SettingsConfigDict(env_file=("../../.env", ".env"), extra="ignore")

    database_url: str = "postgresql://app:app@localhost:5432/app"
    database_url_test: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
