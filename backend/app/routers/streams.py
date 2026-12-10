from __future__ import annotations

import asyncio
import base64
import contextlib
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..config import settings
from ..deps import adb
from ..errors import AdbError
from ..security import ws_authorized

router = APIRouter(tags=["streams"])


class Sender:
    """Serialize sends so concurrent tasks cannot corrupt a WebSocket."""

    def __init__(self, ws: WebSocket) -> None:
        self.ws = ws
        self.lock = asyncio.Lock()
        self.closed = False

    async def send(self, payload: dict) -> bool:
        async with self.lock:
            if self.closed:
                return False
            try:
                await self.ws.send_json(payload)
                return True
            except Exception:  # noqa: BLE001 - socket may close at any moment
                self.closed = True
                return False


async def _watch(ws: WebSocket) -> None:
    try:
        while True:
            await ws.receive_text()
    except Exception:  # noqa: BLE001 - any receive error means the client is gone
        return


async def _resolve(ws: WebSocket) -> str | None:
    try:
        return await adb.resolve(ws.query_params.get("serial"))
    except AdbError as exc:
        await ws.send_json({"type": "error", "detail": str(exc)})
        await ws.close()
        return None


def _png_size(data: bytes) -> tuple[int | None, int | None]:
    if len(data) >= 24 and data.startswith(b"\x89PNG\r\n\x1a\n"):
        return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
    return None, None


@router.websocket("/api/logcat")
async def logcat(ws: WebSocket) -> None:
    await ws.accept()
    if not ws_authorized(ws):
        await ws.close(code=4401)
        return
    serial = await _resolve(ws)
    if serial is None:
        return

    if ws.query_params.get("clear") == "1":
        await adb.run("logcat", "-c", serial=serial, check=False)

    args: list[object] = ["logcat", "-v", "threadtime"]
    pid = ws.query_params.get("pid", "")
    if pid.isdigit():
        args += ["--pid", pid]
    filter_spec = ws.query_params.get("filter", "").strip()
    if filter_spec:
        args += filter_spec.split()

    sender = Sender(ws)
    try:
        proc = await adb.popen(*args, serial=serial)
    except AdbError as exc:
        await sender.send({"type": "error", "detail": str(exc)})
        await ws.close()
        return

    await sender.send({"type": "started", "serial": serial, "argv": filter_spec or "*:V"})

    async def pump() -> None:
        assert proc.stdout is not None
        while True:
            line = await proc.stdout.readline()
            if not line:
                break
            if not await sender.send({"type": "line", "data": line.decode(errors="replace").rstrip("\r\n")}):
                break
        await sender.send({"type": "exit"})

    tasks = [asyncio.create_task(pump()), asyncio.create_task(_watch(ws))]
    _done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)
    if proc.returncode is None:
        proc.kill()
        await proc.wait()


@router.websocket("/api/shell")
async def shell(ws: WebSocket) -> None:
    await ws.accept()
    if not ws_authorized(ws):
        await ws.close(code=4401)
        return
    if not settings.allow_shell:
        await ws.send_json({"type": "error", "detail": "Shell access is disabled."})
        await ws.close()
        return
    serial = await _resolve(ws)
    if serial is None:
        return

    sender = Sender(ws)
    proc = await adb.popen("shell", serial=serial)
    assert proc.stdin is not None and proc.stdout is not None

    await sender.send(
        {
            "type": "ready",
            "serial": serial,
            "hint": "Interactive device shell. Run `exit` or press Reconnect to restart.",
        }
    )

    async def reader() -> None:
        while True:
            chunk = await proc.stdout.read(4096)
            if not chunk:
                break
            if not await sender.send({"type": "output", "data": chunk.decode(errors="replace")}):
                break
        await sender.send({"type": "exit"})
        with contextlib.suppress(Exception):
            await ws.close()

    read_task = asyncio.create_task(reader())
    try:
        while True:
            raw = await ws.receive_text()
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                message = {"type": "input", "data": raw}
            if message.get("type") == "input":
                data = str(message.get("data", ""))
                proc.stdin.write(data.encode())
                await proc.stdin.drain()
    except WebSocketDisconnect:
        pass
    except RuntimeError:
        # Receiving after the disconnect message was already consumed.
        pass
    finally:
        read_task.cancel()
        await asyncio.gather(read_task, return_exceptions=True)
        if proc.returncode is None:
            proc.kill()
            await proc.wait()


@router.websocket("/api/screen")
async def screen(ws: WebSocket) -> None:
    await ws.accept()
    if not ws_authorized(ws):
        await ws.close(code=4401)
        return
    serial = await _resolve(ws)
    if serial is None:
        return

    try:
        fps = max(1, min(10, int(ws.query_params.get("fps", "3"))))
    except ValueError:
        fps = 3

    sender = Sender(ws)
    interval = 1 / fps
    loop = asyncio.get_running_loop()
    await sender.send({"type": "ready", "fps": fps})

    async def frames() -> None:
        while True:
            started = loop.time()
            try:
                data = await adb.screenshot(serial=serial)
            except AdbError as exc:
                await sender.send({"type": "error", "detail": str(exc)})
                return
            width, height = _png_size(data)
            if not await sender.send(
                {
                    "type": "frame",
                    "data": base64.b64encode(data).decode("ascii"),
                    "width": width,
                    "height": height,
                }
            ):
                return
            await asyncio.sleep(max(0.0, interval - (loop.time() - started)))

    tasks = [asyncio.create_task(frames()), asyncio.create_task(_watch(ws))]
    _done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)
