from __future__ import annotations

import asyncio
import re
import shutil
import tempfile
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, File, Form, UploadFile

from ..config import settings
from ..deps import adb, fastboot
from ..errors import AdbError
from ..models import ConfirmRequest
from ..security import require_dangerous

router = APIRouter(prefix="/api/system", tags=["system"])

_SCREEN = re.compile(r"(?:Override|Physical) size:\s*(\d+)x(\d+)")


def _parse_meminfo(text: str) -> dict[str, int]:
    wanted = {"MemTotal", "MemAvailable", "MemFree", "Cached", "SwapTotal", "SwapFree"}
    values: dict[str, int] = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0].rstrip(":") in wanted:
            try:
                values[parts[0].rstrip(":") + "Kb"] = int(parts[1])
            except ValueError:
                pass
    return values


def _parse_battery(text: str) -> dict[str, object]:
    fields: dict[str, str] = {}
    for line in text.splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        fields[key.strip()] = value.strip()
    battery: dict[str, object] = {}
    for key in ("level", "scale", "voltage", "temperature", "status", "health", "technology"):
        if key in fields:
            value = fields[key]
            battery[key] = int(value) if value.lstrip("-").isdigit() else value
    if "temperature" in fields and fields["temperature"].lstrip("-").isdigit():
        battery["temperatureC"] = int(fields["temperature"]) / 10
    battery["ac_powered"] = fields.get("AC powered") == "true"
    battery["usb_powered"] = fields.get("USB powered") == "true"
    return battery


@router.get("/info")
async def info(serial: str | None = None) -> dict:
    resolved = await adb.resolve(serial)
    props, wm_size, wm_density, meminfo_text, battery_text, uid_text, su_text = await asyncio.gather(
        adb.getprops(serial=resolved),
        adb.shell("wm size", serial=resolved),
        adb.shell("wm density", serial=resolved),
        adb.shell("cat /proc/meminfo", serial=resolved),
        adb.shell("dumpsys battery", serial=resolved),
        adb.shell("id -u", serial=resolved),
        adb.run("shell", "command -v su || which su || true", serial=resolved, check=False),
    )
    meminfo = _parse_meminfo(meminfo_text)
    battery = _parse_battery(battery_text)
    uid = uid_text.strip()
    su = str(su_text).strip()

    size_match = _SCREEN.search(wm_size)
    density_match = re.search(r"(\d+)", wm_density)
    screen = None
    if size_match:
        screen = {
            "width": int(size_match.group(1)),
            "height": int(size_match.group(2)),
            "density": int(density_match.group(1)) if density_match else None,
        }

    props_subset = {
        key: props.get(key)
        for key in (
            "ro.product.manufacturer",
            "ro.product.model",
            "ro.product.device",
            "ro.build.version.release",
            "ro.build.version.sdk",
            "ro.build.type",
            "ro.build.display.id",
            "ro.bootloader",
            "ro.serialno",
            "ro.debuggable",
            "ro.secure",
            "ro.boot.verifiedbootstate",
            "ro.boot.flash.locked",
        )
    }

    return {
        "serial": resolved,
        "props": props_subset,
        "screen": screen,
        "memoryKb": meminfo,
        "battery": battery,
        "root": {"uid": uid, "suBinary": su or None, "isRoot": uid == "0"},
    }


@router.get("/root")
async def root_status(serial: str | None = None) -> dict:
    resolved = await adb.resolve(serial)
    uid = (await adb.shell("id -u", serial=resolved)).strip()
    su = (await adb.shell("command -v su || which su", serial=resolved)).strip()
    props = await adb.getprops(serial=resolved)
    return {
        "uid": uid,
        "isRoot": uid == "0",
        "suBinary": su or None,
        "debuggable": props.get("ro.debuggable"),
        "secure": props.get("ro.secure"),
        "verifiedBootState": props.get("ro.boot.verifiedbootstate"),
        "bootloaderLocked": props.get("ro.boot.flash.locked"),
    }


@router.post("/root")
async def enable_root(serial: str | None = None, body: ConfirmRequest | None = None) -> dict:
    require_dangerous(body.confirm if body else "", "ROOT")
    resolved = await adb.resolve(serial)
    output = await adb.run("root", serial=resolved, timeout=30, check=False)
    return {"output": str(output).strip()}


@router.get("/fastboot")
async def fastboot_devices() -> dict:
    if not fastboot.available:
        return {"available": False, "devices": [], "hint": "Install platform-tools / set FASTBOOT_PATH."}
    return {"available": True, "devices": await fastboot.devices()}


@router.get("/fastboot/getvar")
async def fastboot_getvar(name: str, serial: str | None = None) -> dict:
    value = await fastboot.getvar(name, serial=serial)
    return {"name": name, "value": value}


@router.post("/fastboot/unlock")
async def bootloader_unlock(body: ConfirmRequest, serial: str | None = None) -> dict:
    require_dangerous(body.confirm, "UNLOCK")
    logs: list[str] = []
    try:
        logs.append(await fastboot.run("flashing", "unlock", serial=serial, timeout=120))
    except AdbError as exc:
        logs.append(f"flashing unlock failed: {exc}")
        logs.append(await fastboot.run("oem", "unlock", serial=serial, timeout=120))
    return {"ok": True, "output": "\n".join(logs).strip()}


@router.post("/fastboot/flash")
async def fastboot_flash(
    image: Annotated[UploadFile, File()],
    partition: Annotated[str, Form()],
    confirm: Annotated[str, Form()] = "",
    serial: str | None = None,
) -> dict:
    if not re.fullmatch(r"[a-zA-Z0-9_]+", partition):
        raise AdbError("Invalid partition name")
    require_dangerous(confirm, "FLASH")
    tmpdir = Path(tempfile.mkdtemp(prefix="atools-fb-"))
    target = tmpdir / (image.filename or "image.img")
    try:
        with target.open("wb") as out:
            while chunk := await image.read(1024 * 1024):
                out.write(chunk)
        output = await fastboot.run("flash", partition, str(target), serial=serial, timeout=600)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return {"ok": True, "output": output.strip()}


@router.post("/fastboot/reboot")
async def fastboot_reboot(serial: str | None = None, body: ConfirmRequest | None = None) -> dict:
    require_dangerous(body.confirm if body else "", "REBOOT")
    output = await fastboot.run("reboot", serial=serial, timeout=60)
    return {"ok": True, "output": output.strip()}


@router.get("/tools")
async def tools_status() -> dict:
    import shutil as _shutil

    return {
        "adb": settings.adb_path,
        "fastboot": settings.fastboot_path,
        "scrcpy": _shutil.which("scrcpy"),
        "apktool": _shutil.which("apktool"),
        "zipalign": _shutil.which("zipalign"),
        "apksigner": _shutil.which("apksigner"),
        "allowShell": settings.allow_shell,
        "allowDangerous": settings.allow_dangerous,
    }
