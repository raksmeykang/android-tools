from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .errors import AdbError
from .routers import devices, files, metrics, packages, streams, system, update
from .security import check_token

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("android-tools")

app = FastAPI(
    title="Android Tools",
    version="0.1.0",
    description="Cross-platform ADB/fastboot control panel.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    if (
        request.url.path.startswith("/api")
        and request.url.path != "/api/health"
        and not check_token(request)
    ):
        return JSONResponse({"detail": "Unauthorized"}, status_code=401)
    return await call_next(request)


@app.exception_handler(AdbError)
async def adb_error_handler(request: Request, exc: AdbError) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=502)


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception) -> JSONResponse:
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse({"detail": "Internal error", "error": str(exc)}, status_code=500)


@app.get("/api/health")
async def health() -> dict:
    return {
        "ok": True,
        "adb": settings.adb_path,
        "fastboot": settings.fastboot_path,
        "allowShell": settings.allow_shell,
        "allowDangerous": settings.allow_dangerous,
    }


for module in (devices, packages, files, system, metrics, streams, update):
    app.include_router(module.router)


_PLACEHOLDER = """<!doctype html>
<html><head><meta charset="utf-8"><title>Android Tools backend</title>
<style>body{font:15px system-ui;max-width:760px;margin:80px auto;padding:0 24px;background:#0f1115;color:#e6e8ee}
code{background:#1b1f2a;padding:2px 6px;border-radius:4px}a{color:#7aa2ff}</style></head>
<body><h1>Android Tools backend is running</h1>
<p>The API is live at <code>/api</code>. The web UI has not been built yet.</p>
<p>Development: <code>cd frontend &amp;&amp; npm install &amp;&amp; npm run dev</code><br>
Production: <code>cd frontend &amp;&amp; npm run build</code>, then restart the backend.<br>
API docs: <a href="/docs">/docs</a></p></body></html>
"""


if settings.frontend_dist.is_dir() and (settings.frontend_dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=settings.frontend_dist, html=True), name="ui")
    log.info("Serving UI from %s", settings.frontend_dist)
else:

    @app.get("/", response_class=HTMLResponse)
    async def placeholder() -> str:
        return _PLACEHOLDER
