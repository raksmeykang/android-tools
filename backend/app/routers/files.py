from __future__ import annotations

import posixpath
import re
import shutil
import tempfile
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from ..config import settings
from ..deps import adb
from ..models import ConfirmRequest

router = APIRouter(prefix="/api/files", tags=["files"])

_LONG = re.compile(
    r"^(?P<perms>[bcdlps-][rwxsStT-]{9}[.+@]?)\s+(?P<links>\d+)\s+"
    r"(?P<owner>\S+)\s+(?P<group>\S+)\s+(?P<size>\d+)\s+"
    r"(?P<date>\d{4}-\d{2}-\d{2})\s+(?P<time>\d{2}:\d{2})\s+(?P<name>.+)$"
)
_LONG_OLD = re.compile(
    r"^(?P<perms>[bcdlps-][rwxsStT-]{9}[.+@]?)\s+(?P<links>\d+)\s+"
    r"(?P<owner>\S+)\s+(?P<group>\S+)\s+(?P<size>\d+)\s+"
    r"(?P<date>[A-Z][a-z]{2}\s+\d+\s+[\d:]{4,5})\s+(?P<name>.+)$"
)


def clean_remote(path: str | None) -> str:
    path = (path or "/sdcard").strip()
    if "\x00" in path:
        raise HTTPException(status_code=422, detail="Invalid path")
    if not path.startswith("/"):
        path = "/" + path
    normalized = posixpath.normpath(path)
    return normalized or "/"


def _kind(perms: str) -> str:
    return {"d": "dir", "l": "link", "-": "file"}.get(perms[0], "other")


@router.get("")
async def list_files(path: str = "/sdcard", serial: str | None = None) -> dict:
    resolved = await adb.resolve(serial)
    remote = clean_remote(path)
    quoted = remote.replace("'", "'\\''")
    listing = quoted if remote == "/" else quoted + "/"
    output = await adb.shell(f"ls -la '{listing}'", serial=resolved, timeout=30)

    entries: list[dict[str, object]] = []
    for line in output.splitlines():
        line = line.rstrip("\r")
        if not line or line.startswith("total "):
            continue
        match = _LONG.match(line) or _LONG_OLD.match(line)
        if not match:
            continue
        name = match.group("name")
        link_target = None
        if " -> " in name:
            name, link_target = name.split(" -> ", 1)
        if name in (".", ".."):
            continue
        kind = _kind(match.group("perms"))
        entries.append(
            {
                "name": name,
                "path": posixpath.join(remote, name),
                "type": kind,
                "size": int(match.group("size")),
                "permissions": match.group("perms"),
                "owner": match.group("owner"),
                "group": match.group("group"),
                "modified": f"{match.group('date')} {match.group('time')}".strip(),
                "linkTarget": link_target,
            }
        )

    entries.sort(key=lambda e: (e["type"] != "dir", str(e["name"]).lower()))
    parent = posixpath.dirname(remote) or "/"
    return {"serial": resolved, "path": remote, "parent": parent, "entries": entries}


@router.get("/download")
async def download(path: str, serial: str | None = None) -> StreamingResponse:
    resolved = await adb.resolve(serial)
    remote = clean_remote(path)
    quoted = remote.replace("'", "'\\''")
    kind = (
        await adb.shell(
            f"if [ -f '{quoted}' ]; then echo file; "
            f"elif [ -d '{quoted}' ]; then echo dir; else echo none; fi",
            serial=resolved,
        )
    ).strip()
    if kind == "dir":
        raise HTTPException(
            status_code=400,
            detail="Directories cannot be streamed. Select a file or archive it on-device first.",
        )
    if kind != "file":
        raise HTTPException(status_code=404, detail="File not found")

    name = posixpath.basename(remote) or "download.bin"
    return StreamingResponse(
        adb.stream("exec-out", "cat", remote, serial=resolved),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}",
            "Cache-Control": "no-store",
        },
    )


@router.post("/upload")
async def upload(
    files: Annotated[list[UploadFile], File()],
    path: str = "/sdcard",
    serial: str | None = None,
) -> dict:
    resolved = await adb.resolve(serial)
    directory = clean_remote(path)
    limit = settings.max_upload_mb * 1024 * 1024
    tmpdir = Path(tempfile.mkdtemp(prefix="atools-"))
    results: list[dict[str, object]] = []
    try:
        for upload_file in files:
            name = Path(upload_file.filename or "upload.bin").name
            target = tmpdir / name
            size = 0
            with target.open("wb") as out:
                while chunk := await upload_file.read(1024 * 1024):
                    size += len(chunk)
                    if size > limit:
                        raise HTTPException(
                            status_code=413,
                            detail=f"{name} exceeds ATOOLS_MAX_UPLOAD_MB={settings.max_upload_mb}",
                        )
                    out.write(chunk)
            remote = posixpath.join(directory, name)
            output = await adb.run("push", str(target), remote, serial=resolved, timeout=600)
            results.append({"name": name, "bytes": size, "output": str(output).strip()})
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return {"ok": True, "uploaded": results}


@router.post("/mkdir")
async def make_directory(path: str, serial: str | None = None) -> dict:
    resolved = await adb.resolve(serial)
    remote = clean_remote(path)
    quoted = remote.replace("'", "'\\''")
    await adb.shell(f"mkdir -p '{quoted}'", serial=resolved)
    return {"ok": True, "path": remote}


@router.post("/delete")
async def delete(path: str, body: ConfirmRequest, serial: str | None = None) -> dict:
    if body.confirm.strip().upper() != "DELETE":
        raise HTTPException(
            status_code=400,
            detail='Send confirm="DELETE" to permanently remove files or directories.',
        )
    resolved = await adb.resolve(serial)
    remote = clean_remote(path)
    if remote in ("/", "/sdcard", "/storage/emulated/0"):
        raise HTTPException(status_code=403, detail="Refusing to delete a root storage path")
    quoted = remote.replace("'", "'\\''")
    await adb.shell(f"rm -rf '{quoted}'", serial=resolved, timeout=60)
    return {"ok": True, "path": remote}


@router.get("/storage")
async def storage(serial: str | None = None) -> dict:
    resolved = await adb.resolve(serial)
    text = await adb.shell("df -k /data /storage/emulated/0 2>/dev/null", serial=resolved)
    rows: list[dict[str, object]] = []
    for line in text.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 6:
            continue
        try:
            size = int(parts[1])
            used = int(parts[2])
            avail = int(parts[3])
        except ValueError:
            continue
        rows.append(
            {
                "filesystem": parts[0],
                "mount": parts[-1],
                "sizeKb": size,
                "usedKb": used,
                "availKb": avail,
                "usedPct": round(used / size * 100, 1) if size else 0,
            }
        )
    return {"serial": resolved, "volumes": rows}
