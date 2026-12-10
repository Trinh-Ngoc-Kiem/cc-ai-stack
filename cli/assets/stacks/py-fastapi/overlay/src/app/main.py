from fastapi import APIRouter, FastAPI

from app import health, items
from app.errors import register_error_handlers


def create_app() -> FastAPI:
    app = FastAPI(title="__PROJECT_NAME__", docs_url="/api/docs", openapi_url="/api/openapi.json")
    register_error_handlers(app)
    api = APIRouter(prefix="/api")
    api.include_router(health.router)
    api.include_router(items.router)
    app.include_router(api)
    return app


app = create_app()
