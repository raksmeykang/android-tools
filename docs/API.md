# API Reference

Base URL: `http://127.0.0.1:8790`. All endpoints are under `/api`.

- Auth (when `ATOOLS_TOKEN` is set): header `X-Auth-Token: <token>` for HTTP,
  `?token=<token>` for WebSockets and downloads.
- `serial` is optional when exactly one device is connected.
- Errors are JSON: `{ "detail": "..." }` with 4xx/5xx status. adb failures are `502`.

## Host

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Backend/adb/tool status (no auth required) |
| GET | `/api/system/tools` | Detected adb/fastboot/scrcpy/apktool binaries and policy flags |

## Devices

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/devices` | `{available, adb_path, devices:[{serial,state,model,product,connection}]}` |
| POST | `/api/devices/connect` | Body `{host, port}` (port default 5555) |
| POST | `/api/devices/pair` | Body `{host, port, code}` |
| POST | `/api/devices/disconnect` | Optional body `{host, port}`; disconnects all when omitted |
| POST | `/api/devices/{serial}/reboot` | Body `{mode: system\|bootloader\|recovery\|sideload}` |
| GET | `/api/devices/{serial}/screenshot` | PNG image |
| POST | `/api/devices/{serial}/input` | `{action: tap\|swipe\|longpress\|text\|key\|wake, x, y, x2, y2, duration_ms, text, keycode}` |
| GET | `/api/devices/{serial}/apps` | Currently focused activity (best effort) |

## Packages

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/packages` | Query `serial`, `q`, `include_system` |
| GET | `/api/packages/detail` | Query `package`, `serial` - version, SDKs, permissions |
| POST | `/api/packages/install` | Multipart `file` (.apk); query `serial`, `grant_permissions` |
| POST | `/api/packages/uninstall` | Query `package`, `serial`, `keep_data` |
| POST | `/api/packages/clear` | Query `package`, `serial` |
| POST | `/api/packages/disable` | Query `package`, `serial` |
| POST | `/api/packages/enable` | Query `package`, `serial` |
| POST | `/api/packages/stop` | Query `package`, `serial` (force-stop) |
| POST | `/api/packages/launch` | Query `package`, `serial` |
| GET | `/api/packages/apk` | Streams base APK; `X-Apk-Count` header for splits |

## Files

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/files` | Query `path` (default `/sdcard`), `serial` - listing |
| GET | `/api/files/download` | Query `path`, `serial` - streams the file |
| POST | `/api/files/upload` | Multipart `files`; query `path`, `serial` |
| POST | `/api/files/mkdir` | Query `path`, `serial` |
| POST | `/api/files/delete` | Query `path`, `serial`; body `{confirm: "DELETE"}` |
| GET | `/api/files/storage` | Query `serial` - `df` volumes |

## System / power features

Dangerous endpoints need `ATOOLS_ALLOW_DANGEROUS=1` **and** the confirmation phrase.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/system/info` | Query `serial` - props, screen, memory, battery, root |
| GET | `/api/system/root` | Query `serial` - uid, su binary, boot state |
| POST | `/api/system/root` | Query `serial`; body `{confirm: "ROOT"}` - runs `adb root` |
| GET | `/api/system/fastboot` | Fastboot-mode devices |
| GET | `/api/system/fastboot/getvar` | Query `name`, `serial` |
| POST | `/api/system/fastboot/unlock` | Query `serial`; body `{confirm: "UNLOCK"}` |
| POST | `/api/system/fastboot/flash` | Multipart `image` + form `partition`, `confirm: "FLASH"`; query `serial` |
| POST | `/api/system/fastboot/reboot` | Query `serial`; body `{confirm: "REBOOT"}` |

## Metrics

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/metrics` | Query `serial` - battery, memory, cpu, disk, load, uptime |

## Update (self-update)

Compares the local checkout against remote `main` on
`https://github.com/raksmeykang/android-tools/` (fixed public URL, no
credentials). Same auth rule as the other `/api` routes. The System tab
Software update card calls these behind its Check for updates / Update buttons.

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/update/check` | Read-only: `{localSha, remoteSha, upToDate, branch: "main", remoteUrl}`; `upToDate` is `null` when either SHA is unknown |
| POST | `/api/update/apply` | Body `{confirm: "UPDATE"}`; fast-forwards to remote `main` via `git fetch` + `merge --ff-only` only. Refuses with 400 on phrase mismatch, 409 on dirty worktree / non-`main` branch / non-fast-forward, 502/504 on fetch/merge failure. Returns `{ok, oldSha, newSha, remoteSha, upToDate, branch, remoteUrl}` |

```bash
# check for updates
curl http://127.0.0.1:8790/api/update/check

# apply update (clean main worktree only)
curl -X POST http://127.0.0.1:8790/api/update/apply \
  -H 'Content-Type: application/json' -d '{"confirm":"UPDATE"}'
```

## WebSockets

| Path | Query | Messages |
| --- | --- | --- |
| `/api/logcat` | `serial`, `pid`, `filter` (e.g. `ActivityManager:I *:S`), `clear=1` | server: `{type: started\|line\|exit\|error, ...}` |
| `/api/shell` | `serial` | client: `{type:"input", data}`; server: `{type: ready\|output\|exit\|error, ...}` |
| `/api/screen` | `serial`, `fps` (1-10, default 3) | server: `{type: ready\|frame\|error}`; frames are base64 PNG with `width`/`height` |

Unauthorized WebSockets close with code `4401`.

## Examples

```bash
# list devices
curl http://127.0.0.1:8790/api/devices

# install an APK
curl -F file=@app.apk "http://127.0.0.1:8790/api/packages/install?grant_permissions=true"

# take a screenshot
curl -o screen.png http://127.0.0.1:8790/api/devices/SERIAL/screenshot

# tap at 540,1200
curl -X POST http://127.0.0.1:8790/api/devices/SERIAL/input \
  -H 'Content-Type: application/json' -d '{"action":"tap","x":540,"y":1200}'
```
