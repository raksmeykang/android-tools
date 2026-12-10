from __future__ import annotations

import shlex

from fastapi import APIRouter, HTTPException, Response

from ..adb import AdbError
from ..config import settings
from ..deps import adb
from ..models import ConnectRequest, InputRequest, PairRequest, RebootRequest

router = APIRouter(prefix="/api/devices", tags=["devices"])


@router.get("")
async def list_devices() -> dict:
    if not adb.available:
        return {
            "available": False,
            "adb_path": None,
            "devices": [],
            "hint": "Install Android platform-tools or set ADB_PATH.",
        }
    return {
        "available": True,
        "adb_path": settings.adb_path,
        "devices": await adb.devices(),
    }


@router.post("/connect")
async def connect(body: ConnectRequest) -> dict:
    target = f"{body.host.strip()}:{body.port}"
    output = await adb.run("connect", target, timeout=20)
    return {"target": target, "output": str(output).strip()}


@router.post("/pair")
async def pair(body: PairRequest) -> dict:
    target = f"{body.host.strip()}:{body.port}"
    output = await adb.run("pair", target, body.code.strip(), timeout=30)
    return {"target": target, "output": str(output).strip()}


@router.post("/disconnect")
async def disconnect(body: ConnectRequest | None = None) -> dict:
    args: list[object] = ["disconnect"]
    if body and body.host:
        args.append(f"{body.host.strip()}:{body.port}")
    output = await adb.run(*args, timeout=20)
    return {"output": str(output).strip()}


@router.post("/{serial}/reboot")
async def reboot(serial: str, body: RebootRequest | None = None) -> dict:
    mode = body.mode if body else "system"
    if mode == "bootloader" and not settings.allow_dangerous:
        raise HTTPException(
            status_code=403,
            detail="Rebooting to bootloader is disabled (ATOOLS_ALLOW_DANGEROUS=0).",
        )
    args: list[object] = ["reboot"]
    if mode != "system":
        args.append(mode)
    await adb.run(*args, serial=serial, timeout=20)
    return {"ok": True, "mode": mode}


@router.get("/{serial}/screenshot")
async def screenshot(serial: str) -> Response:
    image = await adb.screenshot(serial=serial)
    return Response(
        content=image,
        media_type="image/png",
        headers={"Cache-Control": "no-store"},
    )


@router.post("/{serial}/input")
async def input_event(serial: str, body: InputRequest) -> dict:
    command: str
    if body.action == "tap":
        if body.x is None or body.y is None:
            raise HTTPException(status_code=422, detail="tap requires x and y")
        command = f"input tap {body.x} {body.y}"
    elif body.action == "swipe":
        if None in (body.x, body.y, body.x2, body.y2):
            raise HTTPException(status_code=422, detail="swipe requires x, y, x2, y2")
        command = f"input swipe {body.x} {body.y} {body.x2} {body.y2} {body.duration_ms}"
    elif body.action == "longpress":
        if body.x is None or body.y is None:
            raise HTTPException(status_code=422, detail="longpress requires x and y")
        command = f"input swipe {body.x} {body.y} {body.x} {body.y} {body.duration_ms}"
    elif body.action == "text":
        if not body.text:
            raise HTTPException(status_code=422, detail="text is required")
        escaped = body.text.replace(" ", "%s")
        command = f"input text {shlex.quote(escaped)}"
    elif body.action == "key":
        if body.keycode is None:
            raise HTTPException(status_code=422, detail="key requires keycode")
        command = f"input keyevent {int(body.keycode)}"
    elif body.action == "wake":
        command = "input keyevent KEYCODE_WAKEUP"
    else:  # pragma: no cover - pydantic guards this
        raise HTTPException(status_code=422, detail="unknown action")

    await adb.shell(command, serial=serial)
    return {"ok": True, "action": body.action}


@router.get("/{serial}/apps")
async def screen_apps(serial: str) -> dict:
    """Return the currently visible activity (best effort)."""
    try:
        focus = await adb.shell(
            "dumpsys window windows | grep -E 'mCurrentFocus|mFocusedApp'",
            serial=serial,
        )
    except AdbError:
        focus = ""
    return {"focus": focus.strip()}
