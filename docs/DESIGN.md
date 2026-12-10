# Android Tools - Design

A local control panel for Android devices over `adb` (and `fastboot` for bootloader
work), running on Linux and Windows.

## 1. Goals and scope

In scope:

- Device management: list/select devices, USB and wireless ADB, pairing, reboot,
  screenshots, remote input.
- App management: list/install/uninstall/clear/disable/launch/stop, permission view,
  APK download.
- File explorer: browse, pull, push, mkdir, delete, storage usage.
- Logcat viewer with filters, search, pause, export.
- Interactive shell.
- Screen mirroring with tap/key/text input (screencap-based).
- Performance monitor: CPU, memory, battery, disk, load, uptime.
- Power features behind explicit gates: `adb root`, bootloader unlock, fastboot flash.

Out of scope for v1: multi-user server deployment, cloud relay, iOS.

Non-negotiable: the only device dependency is `adb`/`fastboot` from Android
platform-tools. Everything else is optional.

## 2. Stack decision

Two candidates were evaluated.

| Criteria | Python + Next.js | Full Rust (Tauri) |
| --- | --- | --- |
| Time to working product | Fast: adb is just subprocess plumbing | Slower: async process, WS, UI glue all in Rust |
| Distribution | Python runtime + Node build step, or PyInstaller | One small native binary |
| UI iteration | Best-in-class (Next.js) | Same web UI, but Rust build cycle |
| Cross-platform ADB quirks | Handled once in Python | Handled once in Rust |
| Extensibility (APK patching, plugins) | Easy: call apktool etc. from Python | Also easy, but more code per feature |
| Binary size | ~15 MB onefile + static UI | ~10 MB |
| Long-term maintenance | Larger dependency surface | Smallest dependency surface |

Decision: **Python (FastAPI) backend + Next.js frontend**, because the entire
logic is process orchestration and parsing, where Python is fastest to build and
extend, and the UI is where most iteration happens. The frontend is a static
export served by the backend, so production needs a single process. A Tauri/Rust
port stays possible because the API contract is HTTP/WS, not Python-specific.

Alternative kept open: replacing FastAPI with Rust (axum) later without touching
the UI, since the frontend only talks to the documented API.

## 3. Architecture

```
+---------------------------- Browser ----------------------------+
| Next.js UI (static export)  Apps Files Logcat Shell Screen ...  |
+-------------------------------+---------------------------------+
                                | HTTP + WebSocket (localhost)
+-------------------------------v---------------------------------+
| FastAPI backend                                                 |
|  routers/: devices packages files system metrics streams        |
|  adb.py     async subprocess wrapper (exec, no shell)            |
|  fastboot.py bootloader wrapper                                 |
|  security.py token / dangerous-op gates                         |
+-------------------------------+---------------------------------+
                                | adb / fastboot
+-------------------------------v---------------------------------+
| USB or wireless Android device                                  |
+-----------------------------------------------------------------+
```

The backend is the only process that talks to the device. The UI never shells out.

### Layout

```
backend/
  requirements.txt
  run.py                  # uvicorn entry point
  app/
    main.py               # app factory, middleware, error mapping, static mount
    config.py             # cross-platform adb/fastboot discovery, policy flags
    adb.py                # async adb wrapper + device resolution
    fastboot.py           # async fastboot wrapper
    deps.py               # shared adb/fastboot instances
    errors.py             # AdbError
    models.py             # pydantic request models
    security.py           # token check, dangerous-op confirmation
    routers/
      devices.py          # devices, connect/pair, reboot, screenshot, input
      packages.py         # app management
      files.py            # file explorer
      system.py           # device info, root, fastboot
      metrics.py          # performance monitor
      streams.py          # WebSockets: logcat, shell, screen
      update.py           # self-update: check remote main, fast-forward apply
frontend/
  app/page.tsx            # tab shell
  components/*.tsx        # one component per feature
  components/UpdatePanel.tsx  # Software update card (Check for updates / Update buttons)
  lib/api.ts              # typed API client, WS URL builder
  lib/ui.tsx              # shared UI primitives
docs/
assets/android-tools.desktop  # desktop entry template (@@EXEC@@/@@PATH@@)
scripts/                  # dev.* / build-ui.* / install.sh / install.ps1 / install.bat
```

## 4. ADB layer

- `asyncio.create_subprocess_exec` with argument lists - never `shell=True`, so
  serials, package names and remote paths cannot inject host commands.
- Commands that run on the device are passed to `adb shell` as one argument that
  is constructed by the backend (validated package names, quoted paths).
- `resolve(serial)`: selects the device, errors clearly when none/multiple are
  connected, checks state is `device` (not `unauthorized`/`offline`).
- Windows: `creationflags=CREATE_NO_WINDOW` so no console flashes per adb call.
- Tool discovery order: `ADB_PATH`/`FASTBOOT_PATH` env ->
  `platform-tools/` next to the project -> Android SDK locations
  (`ANDROID_HOME`, `ANDROID_SDK_ROOT`, `~/Android/Sdk`, `~/Library/Android/sdk`,
  `%LOCALAPPDATA%\Android\Sdk`) -> `PATH`.
- Long-running commands stream over pipes: logcat lines, shell stdin/stdout,
  file pulls (`exec-out cat`).
- Timeouts on every command; the child is killed on timeout.

## 5. Feature mapping

| Feature | Commands |
| --- | --- |
| Devices | `adb devices -l`, `connect`, `pair`, `disconnect`, `reboot` |
| Screenshot | `adb exec-out screencap -p` |
| Input | `input tap/swipe/text/keyevent` |
| Apps | `pm list packages -f`, `pm path`, `dumpsys package`, `install -r -g`, `uninstall`, `pm clear`, `pm disable-user`, `monkey` launch, `am force-stop` |
| Files | `ls -la`, `exec-out cat`, `adb push`, `mkdir -p`, `rm -rf`, `df -k` |
| Logcat | `adb logcat -v threadtime [--pid N] [filters]` |
| Shell | `adb shell` with piped stdin/stdout |
| Screen | periodic `screencap -p` (3 fps default) |
| Monitor | `dumpsys battery`, `/proc/meminfo`, `dumpsys cpuinfo`, `df -k`, `/proc/loadavg`, `/proc/uptime` |
| Root | `adb root`, `su` detection |
| Bootloader | `fastboot devices/getvar/flash/flashing unlock/oem unlock/reboot` |

## 6. Safety model

- Binds to `127.0.0.1` by default.
- Optional shared secret: `ATOOLS_TOKEN`; HTTP calls use `X-Auth-Token` (or
  `?token=` for downloads), WebSockets use `?token=`.
- `ATOOLS_ALLOW_DANGEROUS=1` is required for root, bootloader unlock, fastboot
  flash/reboot, and reboot-to-bootloader. Each also requires a typed
  confirmation phrase (`ROOT`, `UNLOCK`, `FLASH`, `REBOOT`).
- Destructive file deletion requires `confirm="DELETE"` and refuses storage roots.
- Package names are validated against a strict regex; partition names too.
- Upload size cap (`ATOOLS_MAX_UPLOAD_MB`, default 2 GB).
- Shell access can be disabled (`ATOOLS_ALLOW_SHELL=0`) for kiosk/shared setups.

## 7. Streaming

- Logcat: WebSocket, one reader task pumping lines, one watcher task for client
  close; capped line count client-side.
- Shell: bidirectional WebSocket bridged to `adb shell` stdin/stdout.
- Screen: WebSocket sending base64 PNG frames at N fps; taps computed by scaling
  browser coordinates to device resolution. This is intentionally simple and
  portable; for low latency the roadmap is embedding `scrcpy`.

## 8. Cross-platform notes and packaging (shipped)

- Same code paths on Linux and Windows; only process creation flags and tool
  discovery differ.
- Scripts are provided in bash, PowerShell, and cmd: `scripts/install.sh`,
  `scripts/install.ps1`, `scripts/install.bat` (fresh-clone safe from
  https://github.com/raksmeykang/android-tools/, idempotent venv +
  `backend/requirements.txt` install + conditional npm build), plus `dev.*` /
  `build-ui.*` for development.
- Install verifies before launch (venv python must exist; warns when
  `frontend/out/index.html` is missing) and never deploys blind; it launches
  the backend on `127.0.0.1:8790` with health at `/` and `/docs`.
- Linux launcher: generated `start-android-tools.sh` plus a desktop entry
  installed from the `assets/android-tools.desktop` template (`@@EXEC@@` /
  `@@PATH@@` substituted at install time). Windows: generated
  `Start-AndroidTools.cmd` plus a Start Menu shortcut
  (`Android Tools - Backend 8790.lnk`). Reruns overwrite deterministically;
  shortcut steps are non-fatal with a manual-launch fallback. No secrets are
  printed or stored.
- Production: `npm run build` exports `frontend/out`, and the backend serves it;
  `python run.py` is the only process to run.
- Self-update: `GET /api/update/check` (local HEAD vs remote `main`,
  read-only) and `POST /api/update/apply` (`confirm="UPDATE"`, clean `main`
  worktree, fast-forward `git fetch` + `merge --ff-only` only); the UI is the
  System tab Software update card with Check for updates / Update buttons and
  an `UPDATE` confirmation prompt.

## 9. Roadmap

1. Split APK install (`install-multiple`), APK patching pipeline (apktool,
   zipalign, apksigner) with keystore support.
2. scrcpy integration for low-latency mirroring + audio.
3. Device backup/restore (per-app data via `adb backup`/root tar).
4. Saved command snippets, session history, multi-device parallel panes.
5. Plugin API for custom workflows.
