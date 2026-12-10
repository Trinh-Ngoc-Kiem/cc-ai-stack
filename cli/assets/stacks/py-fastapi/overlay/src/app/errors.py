"""Invalid input answers 400, the status the web app and the browser tests expect."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


async def invalid_request(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    messages = [
        f"{'.'.join(str(part) for part in item['loc'][1:]) or 'body'}: {item['msg']}"
        for item in error.errors()
    ]
    return JSONResponse(
        {"statusCode": 400, "message": messages, "error": "Bad Request"}, status_code=400
    )


def document_400(app: FastAPI) -> None:
    """FastAPI adds a 422 response to the schema; this API answers 400 instead."""
    generate = app.openapi

    def openapi() -> dict[str, Any]:
        spec = generate()
        for path in spec["paths"].values():
            for operation in path.values():
                if operation["responses"].pop("422", None):
                    operation["responses"]["400"] = {"description": "Bad Request"}
        for name in ("HTTPValidationError", "ValidationError"):
            spec.get("components", {}).get("schemas", {}).pop(name, None)
        return spec

    app.openapi = openapi  # type: ignore[method-assign]


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, invalid_request)
    document_400(app)
