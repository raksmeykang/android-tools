from __future__ import annotations

import os

import uvicorn
from app.config import settings


def main() -> None:
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=os.environ.get("ATOOLS_RELOAD") == "1",
    )


if __name__ == "__main__":
    main()
