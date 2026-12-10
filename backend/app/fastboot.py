from __future__ import annotations

import asyncio
import os
import re

from .config import Settings
from .errors import AdbError

CREATE_NO_WINDOW = 0x08000000


class Fastboot:
    """Async wrapper around the fastboot binary (bootloader operations)."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def available(self) -> bool:
        return bool(self.settings.fastboot_path)

    async def run(
        self,
        *args: object,
        serial: str | None = None,
        timeout: float = 120.0,
    ) -> str:
        if not self.settings.fastboot_path:
            raise AdbError(
                "fastboot was not found. Install platform-tools or set FASTBOOT_PATH."
            )
        argv = [self.settings.fastboot_path]
        if serial:
            argv += ["-s", serial]
        argv += [str(a) for a in args]
        kwargs: dict[str, object] = {}
        if os.name == "nt":
            kwargs["creationflags"] = CREATE_NO_WINDOW
        proc = await asyncio.create_subprocess_exec(
            *argv,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            **kwargs,
        )
        try:
            out, _ = await asyncio.wait_for(proc.communicate(), timeout)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            raise AdbError(f"fastboot timed out after {timeout:g}s") from None
        text = out.decode(errors="replace")
        if proc.returncode != 0:
            raise AdbError(text.strip() or f"fastboot exited with {proc.returncode}")
        return text

    async def devices(self) -> list[dict[str, str]]:
        text = await self.run("devices", timeout=20)
        found: list[dict[str, str]] = []
        for line in text.splitlines():
            parts = line.split()
            if len(parts) >= 2 and not line.startswith("List of"):
                found.append({"serial": parts[0], "mode": parts[1]})
        return found

    async def getvar(self, name: str, *, serial: str | None = None) -> str:
        # fastboot getvar writes to stderr; run() merges streams.
        text = await self.run("getvar", name, serial=serial, timeout=20)
        match = re.search(rf"{re.escape(name)}:\s*(.+)", text)
        return match.group(1).strip() if match else text.strip()
