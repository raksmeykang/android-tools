from __future__ import annotations


class AdbError(RuntimeError):
    """Raised when adb is missing, a command fails or times out."""

    def __init__(self, message: str, *, returncode: int | None = None) -> None:
        super().__init__(message)
        self.returncode = returncode


class DangerError(RuntimeError):
    """Raised when a destructive operation is blocked by policy."""
