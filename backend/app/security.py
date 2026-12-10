from __future__ import annotations

import hmac

from fastapi import HTTPException, WebSocket
from starlette.requests import HTTPConnection

from .config import settings


def check_token(conn: HTTPConnection) -> bool:
    """Validate the optional shared secret for HTTP and WebSocket calls."""
    if not settings.token:
        return True
    supplied = conn.headers.get("x-auth-token") or conn.query_params.get("token")
    return bool(supplied) and hmac.compare_digest(supplied, settings.token)


def require_token(conn: HTTPConnection) -> None:
    if not check_token(conn):
        raise HTTPException(status_code=401, detail="Invalid or missing ATOOLS_TOKEN")


def ws_authorized(ws: WebSocket) -> bool:
    return check_token(ws)


def require_dangerous(confirm: str, phrase: str) -> None:
    """Two locks for destructive operations.

    1. ATOOLS_ALLOW_DANGEROUS=1 must be set when starting the server.
    2. The caller must echo an operation-specific phrase (e.g. "UNLOCK").
    """
    if not settings.allow_dangerous:
        raise HTTPException(
            status_code=403,
            detail=(
                "Dangerous operations are disabled. Restart the backend with "
                "ATOOLS_ALLOW_DANGEROUS=1 to enable them."
            ),
        )
    if confirm.strip().upper() != phrase:
        raise HTTPException(
            status_code=400,
            detail=f'Confirmation phrase mismatch. Send confirm="{phrase}" to proceed.',
        )


def require_shell() -> None:
    if not settings.allow_shell:
        raise HTTPException(
            status_code=403,
            detail="Shell access is disabled (ATOOLS_ALLOW_SHELL=0).",
        )
