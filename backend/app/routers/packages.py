from __future__ import annotations

import re
import shutil
import tempfile
from pathlib import Path

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from ..config import settings
from ..deps import adb

router = APIRouter(prefix="/api/packages", tags=["packages"])

_PACKAGE_RE = re.compile(r"^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$")
_LIST_RE = re.compile(r"^package:(?P<apk>.*)=(?P<name>[^=]+)$")
_VERSION_NAME = re.compile(r"versionName=(\S+)")
_VERSION_CODE = re.compile(r"versionCode=(\d+)(?:\s+minSdk=(\d+))?(?:\s+targetSdk=(\d+))?")
_INSTALL_TIME = re.compile(r"(?:firstInstallTime|lastUpdateTime)=(.+)")


def validate_package(package: str) -> str:
    if not _PACKAGE_RE.match(package):
        raise HTTPException(status_code=422, detail="Invalid package name")
    return package


def _parse_listing(text: str) -> dict[str, str]:
    found: dict[str, str] = {}
    for line in text.splitlines():
        match = _LIST_RE.match(line.strip())
        if match:
            found[match.group("name")] = match.group("apk")
    return found


async def _device(serial: str | None) -> str:
    return await adb.resolve(serial)


@router.get("")
async def list_packages(
    serial: str | None = None,
    q: str = "",
    include_system: bool = True,
) -> dict:
    resolved = await _device(serial)
    user = _parse_listing(await adb.shell("pm list packages -3 -f", serial=resolved))
    system = (
        _parse_listing(await adb.shell("pm list packages -s -f", serial=resolved))
        if include_system
        else {}
    )
    disabled_text = await adb.shell("pm list packages -d", serial=resolved)
    disabled = {
        line.split(":", 1)[1].strip()
        for line in disabled_text.splitlines()
        if line.startswith("package:")
    }

    packages: list[dict[str, object]] = []
    for name, apk in {**system, **user}.items():
        if q and q.lower() not in name.lower():
            continue
        packages.append(
            {
                "package": name,
                "apk": apk,
                "system": name in system,
                "disabled": name in disabled,
            }
        )

    packages.sort(key=lambda p: (p["system"], str(p["package"]).lower()))
    return {"serial": resolved, "count": len(packages), "packages": packages}


@router.get("/detail")
async def package_detail(package: str, serial: str | None = None) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    dump = await adb.shell(f"dumpsys package {package}", serial=resolved, timeout=45)

    version_name = _VERSION_NAME.search(dump)
    version_code = _VERSION_CODE.search(dump)
    times = _INSTALL_TIME.findall(dump)
    data_dir = re.search(r"dataDir=(.+)", dump)
    uid = re.search(r"userId=(\d+)", dump)

    permissions: list[dict[str, object]] = []
    seen: set[str] = set()
    for name, granted in re.findall(
        r"^\s*([\w.]+\.permission\.[\w.]+): granted=(true|false)", dump, re.MULTILINE
    ):
        if name in seen:
            continue
        seen.add(name)
        permissions.append({"name": name, "granted": granted == "true"})

    return {
        "package": package,
        "serial": resolved,
        "versionName": version_name.group(1) if version_name else None,
        "versionCode": version_code.group(1) if version_code else None,
        "minSdk": version_code.group(2) if version_code and version_code.group(2) else None,
        "targetSdk": version_code.group(3) if version_code and version_code.group(3) else None,
        "installTimes": times,
        "dataDir": data_dir.group(1).strip() if data_dir else None,
        "uid": uid.group(1) if uid else None,
        "permissions": permissions,
    }


@router.post("/install")
async def install(
    file: UploadFile,
    serial: str | None = None,
    grant_permissions: bool = True,
) -> dict:
    resolved = await _device(serial)
    suffix = Path(file.filename or "app.apk").suffix or ".apk"
    if suffix.lower() != ".apk":
        raise HTTPException(
            status_code=422,
            detail="Expected a single .apk file (split APKs: use adb install-multiple in Shell).",
        )

    limit = settings.max_upload_mb * 1024 * 1024
    tmpdir = Path(tempfile.mkdtemp(prefix="atools-"))
    target = tmpdir / f"upload{suffix}"
    size = 0
    try:
        with target.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(
                        status_code=413,
                        detail=f"APK exceeds ATOOLS_MAX_UPLOAD_MB={settings.max_upload_mb}",
                    )
                out.write(chunk)
        options = ["-r"]
        if grant_permissions:
            options.append("-g")
        output = await adb.install(target, serial=resolved, options=options)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    success = "Success" in output
    return {"ok": success, "output": output, "bytes": size}


@router.post("/uninstall")
async def uninstall(
    package: str,
    serial: str | None = None,
    keep_data: bool = False,
) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    args: list[object] = ["uninstall"]
    if keep_data:
        args.append("-k")
    args.append(package)
    output = await adb.run(*args, serial=resolved, timeout=180)
    text = str(output).strip()
    return {"ok": "Success" in text, "output": text}


@router.post("/clear")
async def clear_data(package: str, serial: str | None = None) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    output = await adb.shell(f"pm clear {package}", serial=resolved)
    return {"ok": "Success" in output, "output": output.strip()}


@router.post("/disable")
async def disable(package: str, serial: str | None = None) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    output = await adb.shell(f"pm disable-user --user 0 {package}", serial=resolved)
    return {"ok": "new state" in output, "output": output.strip()}


@router.post("/enable")
async def enable(package: str, serial: str | None = None) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    output = await adb.shell(f"pm enable {package}", serial=resolved)
    return {"ok": "new state" in output, "output": output.strip()}


@router.post("/stop")
async def stop(package: str, serial: str | None = None) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    await adb.shell(f"am force-stop {package}", serial=resolved)
    return {"ok": True}


@router.post("/launch")
async def launch(package: str, serial: str | None = None) -> dict:
    package = validate_package(package)
    resolved = await _device(serial)
    output = await adb.shell(
        f"monkey -p {package} -c android.intent.category.LAUNCHER 1", serial=resolved
    )
    return {"ok": "Events injected" in output, "output": output.strip()}


@router.get("/apk")
async def download_apk(package: str, serial: str | None = None) -> StreamingResponse:
    """Download the base APK. Split APKs are listed in the X-Apk-Count header."""
    package = validate_package(package)
    resolved = await _device(serial)
    paths = await adb.pm_paths(package, serial=resolved)
    if not paths:
        raise HTTPException(status_code=404, detail="Package or APK path not found")

    filename = f"{package}.apk"
    return StreamingResponse(
        adb.stream("exec-out", "cat", paths[0], serial=resolved),
        media_type="application/vnd.android.package-archive",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Apk-Count": str(len(paths)),
            "Cache-Control": "no-store",
        },
    )
