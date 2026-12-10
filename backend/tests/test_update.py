from __future__ import annotations

import re
import subprocess

from fastapi.testclient import TestClient

from app.config import PROJECT_DIR
from app.main import app
from app.routers import update

_SHA = re.compile(r"^[0-9a-f]{40}$")


def test_parse_ls_remote_valid() -> None:
    out = "bd707749ba8243e66b5e4914eb31173115cc9223\trefs/heads/main\n"
    assert update._parse_ls_remote(out) == "bd707749ba8243e66b5e4914eb31173115cc9223"


def test_parse_ls_remote_invalid() -> None:
    assert update._parse_ls_remote("") is None
    assert update._parse_ls_remote("not-a-sha\trefs/heads/main\n") is None


def test_local_sha_matches_git() -> None:
    expected = subprocess.run(
        ["git", "rev-parse", "HEAD"],
        cwd=str(PROJECT_DIR),
        capture_output=True,
        text=True,
        timeout=10,
    ).stdout.strip()
    client = TestClient(app)
    body = client.get("/api/update/check").json()
    assert body["localSha"] == expected
    assert _SHA.match(body["localSha"])


def test_check_shape_and_no_secrets() -> None:
    client = TestClient(app)
    resp = client.get("/api/update/check")
    assert resp.status_code == 200
    body = resp.json()
    assert set(body) == {"localSha", "remoteSha", "upToDate", "branch", "remoteUrl"}
    assert body["branch"] == "main"
    assert body["remoteUrl"] == "https://github.com/raksmeykang/android-tools/"
    assert body["localSha"] is None or _SHA.match(body["localSha"])
    assert body["remoteSha"] is None or _SHA.match(body["remoteSha"])
    if body["localSha"] and body["remoteSha"]:
        assert body["upToDate"] == (body["localSha"] == body["remoteSha"])
    else:
        assert body["upToDate"] is None
    # Never expose tokens: no credential material in the payload.
    lowered = resp.text.lower()
    assert "atools_token" not in lowered
    assert "bearer" not in lowered


def test_route_registered() -> None:
    # FastAPI nests included routers; openapi() reflects the final paths.
    assert "/api/update/check" in app.openapi()["paths"]
    client = TestClient(app)
    assert client.get("/api/update/check").status_code == 200
