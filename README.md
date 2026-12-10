# Android Tools

A local control panel for Android devices over `adb` - works on **Linux and Windows**.

Manage devices, apps and files, stream logcat, run a shell, mirror and control the
screen, watch performance, and (opt-in) use root / bootloader / fastboot features.

Backend: **Python (FastAPI)**. Frontend: **Next.js** (static export served by the backend).

## Features

- **Devices** - USB and wireless ADB, pairing (Android 11+), reboot, screenshots, remote tap/key/text.
- **Apps** - install APK, uninstall, clear data, disable/enable, launch, force-stop, permission viewer, APK download.
- **Files** - browse the device filesystem, upload/download, create folders, delete, storage usage.
- **Logcat** - live stream, level and text filters, pause, export.
- **Shell** - interactive `adb shell` with quick commands.
- **Screen** - screencap-based mirroring with tap/keyboard/text injection.
- **Monitor** - CPU, memory, battery, disk, load, uptime.
- **System** - device info, root status, fastboot scan, bootloader unlock, partition flashing (gated).

## Requirements

- Python 3.11+
- Android platform-tools (`adb`, and `fastboot` for bootloader features)
- Node.js 20+ only if you want to build or develop the UI

Install platform-tools:

- Linux: `sudo apt install android-tools-adb android-tools-fastboot` (or unzip Google's platform-tools)
- Windows: download Google's platform-tools, unzip, add the folder to `PATH`

The backend finds `adb` from `PATH`, `ADB_PATH`, `platform-tools/` next to the
project, or standard Android SDK locations.

## Install

One-command install from https://github.com/raksmeykang/android-tools/
(fresh-clone safe, idempotent, stores no secrets):

Linux:

```bash
./scripts/install.sh
# options: --no-build --no-launch --no-shortcut
# env: PYTHON, VENV, ATOOLS_HOST (default 127.0.0.1), ATOOLS_PORT (default 8790),
#   SKIP_BUILD=1, NO_LAUNCH=1, SKIP_SHORTCUT=1
```

Windows (PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
# switches: -NoBuild -NoLaunch -NoShortcut
```

Windows (cmd):

```cmd
scripts\install.bat
```

What it does: creates/reuses `.venv`, installs `backend/requirements.txt`,
builds the UI with npm when Node.js 20+ is present (skipped otherwise, the
API still runs), verifies the venv plus `frontend/out/index.html` before
launch, writes a launcher (`start-android-tools.sh` / `Start-AndroidTools.cmd`)
and a desktop/Start Menu entry from `assets/android-tools.desktop`, then starts
the backend on `127.0.0.1:8790`. Health: `http://127.0.0.1:8790` and
`http://127.0.0.1:8790/docs`. When `backend/requirements.txt` is missing next
to the script, it clones https://github.com/raksmeykang/android-tools/.

Self-update: open the System tab → Software update card → Check for updates,
then the Update button (type `UPDATE` to confirm). Check compares local HEAD
with remote `main` on https://github.com/raksmeykang/android-tools/; Update
fast-forwards only on a clean `main` worktree.

## Quick start (development)

Linux:

```bash
./scripts/dev.sh
```

Windows (PowerShell):

```powershell
.\scripts\dev.ps1
```

Then open http://127.0.0.1:8790 - the API docs are at http://127.0.0.1:8790/docs.

Enable **USB debugging** on the phone (Settings -> Developer options) and accept
the RSA fingerprint prompt.

### Develop the UI with hot reload

Terminal 1 - backend:

```bash
cd backend
python -m venv ../.venv
../.venv/bin/pip install -r requirements.txt
../.venv/bin/python run.py
```

Terminal 2 - frontend:

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000, proxies to the backend on :8790
```

### Build the UI into the backend

```bash
./scripts/build-ui.sh          # or .\scripts\build-ui.ps1
```

Then restart the backend; it serves `frontend/out` at http://127.0.0.1:8790.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `ATOOLS_HOST` | `127.0.0.1` | Bind address |
| `ATOOLS_PORT` | `8790` | Port |
| `ATOOLS_TOKEN` | unset | Shared secret required by API/WS clients |
| `ADB_PATH` | auto | Explicit adb executable |
| `FASTBOOT_PATH` | auto | Explicit fastboot executable |
| `ATOOLS_ALLOW_SHELL` | `1` | Set `0` to disable the shell tab |
| `ATOOLS_ALLOW_DANGEROUS` | `0` | Set `1` to enable root/unlock/flash |
| `ATOOLS_MAX_UPLOAD_MB` | `2048` | Upload limit |
| `ATOOLS_FRONTEND_DIST` | `frontend/out` | Static UI directory |

Example: `ATOOLS_ALLOW_DANGEROUS=1 ATOOLS_TOKEN=secret python run.py`

## Safety

Root, bootloader unlock and flashing are disabled by default and additionally
require a typed confirmation phrase. Unlocking the bootloader usually **erases all
data** and may void the warranty. Deleting files requires `DELETE` confirmation.

The server binds to localhost by default. If you expose it on a network, set
`ATOOLS_TOKEN`.

## Project layout

```
backend/    FastAPI app (adb/fastboot wrappers, routers)
frontend/   Next.js UI
docs/       DESIGN.md (architecture), API.md (endpoint reference)
scripts/    dev / build / install scripts for bash, PowerShell, and cmd
          (install.sh, install.ps1, install.bat)
```

## More

- [docs/DESIGN.md](docs/DESIGN.md) - architecture and decisions
- [docs/API.md](docs/API.md) - HTTP and WebSocket API reference

## Troubleshooting

- **`adb: no devices/emulators found`** - cable/data mode, USB debugging enabled, RSA prompt accepted.
- **`unauthorized`** - accept the debugging prompt on the device, or revoke USB debugging authorizations and reconnect.
- **`adb was not found`** - install platform-tools or set `ADB_PATH`.
- **Wireless debugging** - pair first (Wireless debugging -> Pair device with pairing code), then connect to the debugging port.
- **Screen mirroring is choppy** - it polls `screencap`; low fps is expected over USB 2. Install `scrcpy` for low-latency mirroring.
