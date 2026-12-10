from __future__ import annotations

import re

from fastapi import APIRouter

from ..deps import adb

router = APIRouter(prefix="/api/metrics", tags=["metrics"])

_CPU_USAGE = re.compile(
    r"CPU usage:\s*(\d+(?:\.\d+)?)%\s+user\s*\+\s*(\d+(?:\.\d+)?)%\s+kernel"
)
_CPU_PROC = re.compile(r"^\s*(\d+(?:\.\d+)?)%\s+(\d+)/(\S+?):")
_DF = re.compile(r"^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+(\S+)$")


def _meminfo(text: str) -> dict[str, float]:
    values: dict[str, float] = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0].endswith(":"):
            key = parts[0].rstrip(":")
            try:
                values[key] = round(int(parts[1]) / 1024, 1)  # MB
            except ValueError:
                pass
    total = values.get("MemTotal") or 0
    available = values.get("MemAvailable") or values.get("MemFree") or 0
    return {
        "totalMb": round(total, 1),
        "availableMb": round(available, 1),
        "usedMb": round(max(total - available, 0), 1),
        "usedPct": round((1 - available / total) * 100, 1) if total else 0,
        "swapTotalMb": values.get("SwapTotal", 0),
        "swapFreeMb": values.get("SwapFree", 0),
    }


def _battery(text: str) -> dict[str, object]:
    fields: dict[str, str] = {}
    for line in text.splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    result: dict[str, object] = {}
    for key in ("level", "scale", "voltage", "status", "health"):
        if key in fields and fields[key].lstrip("-").isdigit():
            result[key] = int(fields[key])
    if "temperature" in fields and fields["temperature"].lstrip("-").isdigit():
        result["temperatureC"] = round(int(fields["temperature"]) / 10, 1)
    result["acPowered"] = fields.get("AC powered") == "true"
    result["usbPowered"] = fields.get("USB powered") == "true"
    return result


def _cpu(text: str) -> dict[str, object]:
    processes: list[dict[str, object]] = []
    seen: set[str] = set()
    for line in text.splitlines():
        match = _CPU_PROC.match(line)
        if not match:
            continue
        name = match.group(3)
        if name in seen:
            continue
        seen.add(name)
        processes.append(
            {"process": name, "pid": int(match.group(2)), "cpuPct": float(match.group(1))}
        )

    total = 0.0
    usage = _CPU_USAGE.search(text)
    if usage:
        total = round(float(usage.group(1)) + float(usage.group(2)), 1)
    elif processes:
        # dumpsys cpuinfo may omit a total line; sum per-process usage.
        total = min(100.0, round(sum(float(p["cpuPct"]) for p in processes), 1))

    processes.sort(key=lambda p: p["cpuPct"], reverse=True)  # type: ignore[index]
    return {"totalPct": total, "top": processes[:10]}


def _disk(text: str) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for line in text.splitlines()[1:]:
        match = _DF.match(line.strip())
        if not match:
            continue
        size = int(match.group(2))
        used = int(match.group(3))
        rows.append(
            {
                "mount": match.group(6),
                "sizeKb": size,
                "usedKb": used,
                "availKb": int(match.group(4)),
                "usedPct": round(used / size * 100, 1) if size else 0,
            }
        )
    return rows


@router.get("")
async def metrics(serial: str | None = None) -> dict:
    resolved = await adb.resolve(serial)
    battery_text = await adb.shell("dumpsys battery", serial=resolved)
    meminfo_text = await adb.shell("cat /proc/meminfo", serial=resolved)
    cpuinfo_text = await adb.shell("dumpsys cpuinfo", serial=resolved, timeout=45)
    df_text = await adb.shell("df -k /data", serial=resolved)
    loadavg = (await adb.shell("cat /proc/loadavg", serial=resolved)).strip().split()
    uptime_text = (await adb.shell("cat /proc/uptime", serial=resolved)).strip().split()

    return {
        "serial": resolved,
        "battery": _battery(battery_text),
        "memory": _meminfo(meminfo_text),
        "cpu": _cpu(cpuinfo_text),
        "disk": _disk(df_text),
        "load": [float(x) if x.replace(".", "", 1).isdigit() else x for x in loadavg[:3]],
        "uptimeSec": float(uptime_text[0]) if uptime_text and uptime_text[0].replace(".", "", 1).isdigit() else None,
    }
