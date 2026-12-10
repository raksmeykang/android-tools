from __future__ import annotations

import asyncio
import os
import re
from collections.abc import AsyncIterator
from pathlib import Path

from .config import Settings
from .errors import AdbError

# Prevents a console window from flashing on every adb call on Windows.
CREATE_NO_WINDOW = 0x08000000

_DEVICE_LINE = re.compile(r"^(?P<serial>\S+)\s+(?P<state>\S+)(?P<rest>.*)$")
_PROP_LINE = re.compile(r"^\[(?P<key>[^\]]+)\]: \[(?P<value>.*)\]$")


class Adb:
    """Thin, async, shell-safe wrapper around the adb command line.

    All commands use ``create_subprocess_exec`` (never a shell) so device
    serials, paths and package names cannot inject host commands. Commands
    that intentionally execute *on the device* are passed to
    ``adb shell`` as a single argument owned by our code.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def available(self) -> bool:
        return bool(self.settings.adb_path)

    def _argv(self, args: tuple[object, ...], serial: str | None) -> list[str]:
        if not self.settings.adb_path:
            raise AdbError(
                "adb was not found. Install Android platform-tools, add it to PATH, "
                "or set ADB_PATH to the adb executable."
            )
        argv = [self.settings.adb_path]
        if serial:
            argv += ["-s", serial]
        argv += [str(a) for a in args]
        return argv

    @staticmethod
    def _spawn_kwargs() -> dict[str, object]:
        if os.name == "nt":
            return {"creationflags": CREATE_NO_WINDOW}
        return {}

    async def run(
        self,
        *args: object,
        serial: str | None = None,
        timeout: float = 30.0,
        check: bool = True,
        binary: bool = False,
    ) -> bytes | str:
        argv = self._argv(args, serial)
        proc = await asyncio.create_subprocess_exec(
            *argv,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            **self._spawn_kwargs(),
        )
        try:
            out, err = await asyncio.wait_for(proc.communicate(), timeout)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            raise AdbError(
                f"adb timed out after {timeout:g}s: {' '.join(str(a) for a in args)}"
            ) from None
        if check and proc.returncode != 0:
            detail = err.decode(errors="replace").strip() or out.decode(errors="replace").strip()
            raise AdbError(detail or f"adb exited with {proc.returncode}", returncode=proc.returncode)
        return out if binary else out.decode(errors="replace")

    async def popen(
        self,
        *args: object,
        serial: str | None = None,
        stdin: bool = True,
        merge_stderr: bool = True,
    ) -> asyncio.subprocess.Process:
        argv = self._argv(args, serial)
        return await asyncio.create_subprocess_exec(
            *argv,
            stdin=asyncio.subprocess.PIPE if stdin else None,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT if merge_stderr else asyncio.subprocess.PIPE,
            **self._spawn_kwargs(),
        )

    async def stream(
        self,
        *args: object,
        serial: str | None = None,
        chunk_size: int = 64 * 1024,
    ) -> AsyncIterator[bytes]:
        proc = await self.popen(*args, serial=serial, stdin=False)
        try:
            assert proc.stdout is not None
            while True:
                chunk = await proc.stdout.read(chunk_size)
                if not chunk:
                    break
                yield chunk
        finally:
            if proc.returncode is None:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass
                await proc.wait()

    # -- Devices ---------------------------------------------------------

    async def devices(self) -> list[dict[str, str | None]]:
        text = await self.run("devices", "-l", timeout=15)
        assert isinstance(text, str)
        found: list[dict[str, str | None]] = []
        for raw in text.splitlines():
            line = raw.strip()
            if not line or line.startswith(("List of devices", "*")):
                continue
            match = _DEVICE_LINE.match(line)
            if not match:
                continue
            extra = dict(re.findall(r"(\w+):(\S+)", match.group("rest")))
            serial = match.group("serial")
            found.append(
                {
                    "serial": serial,
                    "state": match.group("state"),
                    "model": extra.get("model"),
                    "product": extra.get("product"),
                    "device": extra.get("device"),
                    "transport_id": extra.get("transport_id"),
                    "connection": "network" if ":" in serial else "usb",
                }
            )
        return found

    async def resolve(self, serial: str | None) -> str:
        devices = await self.devices()
        ready = [d for d in devices if d["state"] == "device"]
        if serial:
            match = next((d for d in devices if d["serial"] == serial), None)
            if match and match["state"] == "device":
                return serial
            state = match["state"] if match else "not connected"
            raise AdbError(f"Device {serial} is not ready ({state}).")
        if len(ready) == 1:
            return ready[0]["serial"]  # type: ignore[return-value]
        if not ready:
            raise AdbError(
                "No ready device. Connect over USB with debugging enabled, or use "
                "Wireless debugging (pairing) first."
            )
        raise AdbError("Multiple devices are connected. Select a device first.")

    async def shell(self, command: str, *, serial: str | None = None, timeout: float = 30.0) -> str:
        result = await self.run("shell", command, serial=serial, timeout=timeout)
        assert isinstance(result, str)
        return result

    async def getprops(self, *, serial: str | None = None) -> dict[str, str]:
        text = await self.shell("getprop", serial=serial)
        props: dict[str, str] = {}
        for line in text.splitlines():
            match = _PROP_LINE.match(line.strip())
            if match:
                props[match.group("key")] = match.group("value")
        return props

    async def screenshot(self, *, serial: str | None = None) -> bytes:
        data = await self.run("exec-out", "screencap", "-p", serial=serial, binary=True, timeout=20)
        assert isinstance(data, bytes)
        if not data.startswith(b"\x89PNG"):
            raise AdbError("Device returned an invalid screenshot (is the screen locked?)")
        return data

    # -- Convenience -----------------------------------------------------

    async def install(self, apk: Path, *, serial: str | None = None, options: list[str] | None = None) -> str:
        args: list[object] = ["install"]
        args += options or ["-r", "-g"]
        args.append(str(apk))
        result = await self.run(*args, serial=serial, timeout=600)
        assert isinstance(result, str)
        return result.strip()

    async def pm_paths(self, package: str, *, serial: str | None = None) -> list[str]:
        text = await self.shell(f"pm path {package}", serial=serial)
        return [line.split(":", 1)[1].strip() for line in text.splitlines() if line.startswith("package:")]
