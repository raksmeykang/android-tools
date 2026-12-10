from __future__ import annotations

import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_DIR = BACKEND_DIR.parent


def _which_tool(name: str, env_var: str) -> str | None:
    """Locate adb/fastboot in a cross-platform way.

    Priority: explicit env var > bundled platform-tools > Android SDK
    locations > PATH.
    """
    explicit = os.environ.get(env_var)
    if explicit:
        return explicit

    exe = f"{name}.exe" if os.name == "nt" else name
    search_roots: list[Path] = [BACKEND_DIR, PROJECT_DIR]

    sdk_roots = [
        os.environ.get("ANDROID_HOME"),
        os.environ.get("ANDROID_SDK_ROOT"),
        str(Path.home() / "Android" / "Sdk"),
        str(Path.home() / "Library" / "Android" / "sdk"),
        os.environ.get("LOCALAPPDATA", "") + r"\Android\Sdk" if os.name == "nt" else "",
    ]
    for root in sdk_roots:
        if root:
            search_roots.append(Path(root))

    for root in search_roots:
        for sub in ("platform-tools", "bin", ""):
            candidate = root / sub / exe if sub else root / exe
            if candidate.is_file():
                return str(candidate)

    return shutil.which(name)


@dataclass(slots=True)
class Settings:
    host: str = field(default_factory=lambda: os.environ.get("ATOOLS_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(os.environ.get("ATOOLS_PORT", "8790")))
    token: str | None = field(default_factory=lambda: os.environ.get("ATOOLS_TOKEN") or None)
    adb_path: str | None = field(default_factory=lambda: _which_tool("adb", "ADB_PATH"))
    fastboot_path: str | None = field(
        default_factory=lambda: _which_tool("fastboot", "FASTBOOT_PATH")
    )
    frontend_dist: Path = field(
        default_factory=lambda: Path(
            os.environ.get("ATOOLS_FRONTEND_DIST", PROJECT_DIR / "frontend" / "out")
        )
    )
    # Arbitrary device shell access is a core feature, but can be disabled
    # for shared/kiosk deployments.
    allow_shell: bool = field(
        default_factory=lambda: os.environ.get("ATOOLS_ALLOW_SHELL", "1") == "1"
    )
    # Root, bootloader unlock, fastboot flashing, raw partition writes.
    # Off by default: these are irreversible on some devices.
    allow_dangerous: bool = field(
        default_factory=lambda: os.environ.get("ATOOLS_ALLOW_DANGEROUS", "0") == "1"
    )
    max_upload_mb: int = field(
        default_factory=lambda: int(os.environ.get("ATOOLS_MAX_UPLOAD_MB", "2048"))
    )


settings = Settings()
