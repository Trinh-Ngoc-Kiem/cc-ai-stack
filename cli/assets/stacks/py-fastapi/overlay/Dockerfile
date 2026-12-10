FROM python:3.13-alpine AS build
COPY --from=ghcr.io/astral-sh/uv:__UV_VERSION__ /uv /usr/local/bin/uv
ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
WORKDIR /app/apps/api
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --locked --no-dev
# Only what runs is copied, so a local .venv or cache never ends up in the image.
COPY apps/api/alembic.ini ./
COPY apps/api/migrations migrations
COPY apps/api/src src

FROM python:3.13-alpine
ENV PATH=/app/apps/api/.venv/bin:$PATH PYTHONPATH=/app/apps/api/src PYTHONUNBUFFERED=1
RUN adduser -D app
# The virtual environment holds absolute paths, so it stays where it was built.
WORKDIR /app/apps/api
COPY --from=build /app/apps/api ./
USER app
EXPOSE 3001
# Applies pending migrations, then starts. Suitable for a single instance.
CMD ["sh", "-c", "alembic upgrade head && exec python src/serve.py"]
