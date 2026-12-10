from __future__ import annotations

import asyncio
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException

from ..config import PROJECT_DIR
from ..models import ConfirmRequest

router = APIRouter(prefix="/api/update", tags=["update"])

#: Public repo used for the remote comparison. Fixed constant — never built
#: from user input and never combined with credentials.
REMOTE_URL = "https://github.com/raksmeykang/android-tools/"
REMOTE_REF = "refs/heads/main"

LOCAL_TIMEOUT = 10.0
REMOTE_TIMEOUT = 15.0
FETCH_TIMEOUT = 60.0
STATUS_TIMEOUT = 10.0
MERGE_TIMEOUT = 60.0

APPLY_CONFIRM = "UPDATE"

_SHA = re.compile(r"^[0-9a-f]{40}$")


async def _run_git(args: list[str], cwd: Path, timeout: float) -> tuple[int, str, str]:
    """Run git with an argv list (never a shell) and a hard timeout.

    Returns (returncode, stdout, stderr) with output stripped. Raises
    ``TimeoutError`` / ``OSError`` to the caller on timeout or missing binary.
    """
    proc = await asyncio.create_subprocess_exec(
        "git",
        *args,
        cwd=str(cwd),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except (asyncio.TimeoutError, TimeoutError):
        try:
            proc.kill()
        except ProcessLookupError:
            pass
        await proc.wait()
        raise TimeoutError(f"git {' '.join(args)} timed out after {timeout:g}s") from None
    return proc.returncode or 0, out.decode(errors="replace").strip(), err.decode(
        errors="replace"
    ).strip()


def _parse_ls_remote(output: str) -> str | None:
    """Extract the SHA from ``git ls-remote`` output (``<sha>\\t<ref>``)."""
    for line in output.splitlines():
        parts = line.split()
        if parts and _SHA.match(parts[0]):
            return parts[0]
    return None


async def local_sha(timeout: float = LOCAL_TIMEOUT) -> str | None:
    """Local HEAD SHA via ``git rev-parse HEAD`` (no pull, no fetch)."""
    try:
        code, out, _ = await _run_git(["rev-parse", "HEAD"], PROJECT_DIR, timeout)
    except (TimeoutError, OSError):
        return None
    if code != 0:
        return None
    return out if _SHA.match(out) else None


async def remote_main_sha(timeout: float = REMOTE_TIMEOUT) -> str | None:
    """Remote ``main`` SHA via ``git ls-remote`` (no pull, no clone)."""
    try:
        code, out, _ = await _run_git(
            ["ls-remote", REMOTE_URL, REMOTE_REF], PROJECT_DIR, timeout
        )
    except (TimeoutError, OSError):
        return None
    if code != 0:
        return None
    return _parse_ls_remote(out)


@router.get("/check")
async def check() -> dict:
    """Compare the local checkout against remote ``main`` without pulling.

    Safe by construction: fixed argv lists, subprocesses spawned without a
    shell, hard timeouts, a constant public URL, and no credentials are ever
    used or returned.
    """
    local = await local_sha()
    remote = await remote_main_sha()
    up_to_date: bool | None = None
    if local is not None and remote is not None:
        up_to_date = local == remote
    return {
        "localSha": local,
        "remoteSha": remote,
        "upToDate": up_to_date,
        "branch": "main",
        "remoteUrl": REMOTE_URL,
    }


async def _current_branch(timeout: float = STATUS_TIMEOUT) -> str | None:
    """Current branch name, or None when it cannot be determined."""
    try:
        code, out, _ = await _run_git(
            ["rev-parse", "--abbrev-ref", "HEAD"], PROJECT_DIR, timeout
        )
    except (TimeoutError, OSError):
        return None
    if code != 0:
        return None
    return out.strip() or None


async def _is_dirty(timeout: float = STATUS_TIMEOUT) -> bool | None:
    """True when the worktree has staged/unstaged/untracked changes.

    Returns None when git itself failed (unknown state — caller refuses).
    Untracked files count as dirty so an update never orphans local work.
    """
    try:
        code, out, _ = await _run_git(
            ["status", "--porcelain"], PROJECT_DIR, timeout
        )
    except (TimeoutError, OSError):
        return None
    if code != 0:
        return None
    return bool(out.strip())


async def _fetch_main(timeout: float = FETCH_TIMEOUT) -> tuple[bool, str]:
    """Fetch remote ``main`` from the fixed public URL (no pull, no checkout).

    Uses a fixed argv list — never a shell, never user-supplied URLs/refs.
    Returns (ok, stderr_tail).
    """
    try:
        code, _out, err = await _run_git(
            ["fetch", REMOTE_URL, REMOTE_REF], PROJECT_DIR, timeout
        )
    except TimeoutError:
        raise HTTPException(
            status_code=504, detail=f"git fetch timed out after {timeout:g}s"
        ) from None
    except OSError as exc:
        raise HTTPException(
            status_code=500, detail=f"git fetch failed: {exc}"
        ) from None
    return code == 0, err


async def _fetch_head_sha(timeout: float = STATUS_TIMEOUT) -> str | None:
    """SHA of FETCH_HEAD written by the preceding ``git fetch``."""
    try:
        code, out, _ = await _run_git(
            ["rev-parse", "FETCH_HEAD"], PROJECT_DIR, timeout
        )
    except (TimeoutError, OSError):
        return None
    if code != 0:
        return None
    return out if _SHA.match(out) else None


@router.post("/apply")
async def apply(body: ConfirmRequest | None = None) -> dict:
    """Fast-forward the checkout to remote ``main``.

    Safety gates (all enforced server-side):

    - the caller must send ``confirm="UPDATE"``;
    - the worktree must be clean (``git status --porcelain`` empty,
      untracked files count as dirty) — otherwise 409;
    - the checkout must be on branch ``main`` — otherwise 409;
    - only ``git fetch <REMOTE_URL> refs/heads/main`` followed by
      ``git merge --ff-only FETCH_HEAD`` is ever run: fixed argv lists,
      spawned without a shell, each with a hard timeout, fixed public URL,
      no credentials, no checkout/merge-commit/rebase;
    - the response returns the new HEAD SHA.
    """
    confirm = body.confirm if body else ""
    if confirm.strip().upper() != APPLY_CONFIRM:
        raise HTTPException(
            status_code=400,
            detail=f'Confirmation phrase mismatch. Send confirm="{APPLY_CONFIRM}" to proceed.',
        )

    dirty = await _is_dirty()
    if dirty is None:
        raise HTTPException(
            status_code=500, detail="Unable to determine worktree status"
        )
    if dirty:
        raise HTTPException(
            status_code=409,
            detail="Refusing to update: worktree is dirty (staged, unstaged, or untracked changes present)",
        )

    branch = await _current_branch()
    if branch is None:
        raise HTTPException(
            status_code=500, detail="Unable to determine current branch"
        )
    if branch != "main":
        raise HTTPException(
            status_code=409,
            detail="Refusing to update: not on branch main",
        )

    old_sha = await local_sha()

    ok, err = await _fetch_main()
    if not ok:
        raise HTTPException(
            status_code=502,
            detail=f"git fetch from {REMOTE_URL} failed: {err[:500]}".strip(),
        )

    remote_sha = await _fetch_head_sha()
    if remote_sha is None:
        raise HTTPException(
            status_code=502, detail="git fetch succeeded but FETCH_HEAD is unreadable"
        )

    try:
        code, _out, merge_err = await _run_git(
            ["merge", "--ff-only", "FETCH_HEAD"], PROJECT_DIR, MERGE_TIMEOUT
        )
    except TimeoutError:
        raise HTTPException(
            status_code=504,
            detail=f"git merge --ff-only timed out after {MERGE_TIMEOUT:g}s",
        ) from None
    except OSError as exc:
        raise HTTPException(
            status_code=500, detail=f"git merge --ff-only failed: {exc}"
        ) from None
    if code != 0:
        raise HTTPException(
            status_code=409,
            detail=f"Refusing non-fast-forward update: {merge_err[:500]}".strip(),
        )

    new_sha = await local_sha()
    if new_sha is None or not _SHA.match(new_sha):
        raise HTTPException(
            status_code=500, detail="Update ran but new HEAD SHA is unreadable"
        )
    up_to_date: bool | None = None
    if remote_sha is not None:
        up_to_date = new_sha == remote_sha
    return {
        "ok": True,
        "oldSha": old_sha,
        "newSha": new_sha,
        "remoteSha": remote_sha,
        "upToDate": up_to_date,
        "branch": "main",
        "remoteUrl": REMOTE_URL,
    }
