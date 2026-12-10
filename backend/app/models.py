from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ConnectRequest(BaseModel):
    host: str
    port: int = 5555


class PairRequest(BaseModel):
    host: str
    port: int
    code: str


class RebootRequest(BaseModel):
    mode: Literal["system", "bootloader", "recovery", "sideload"] = "system"


class InputRequest(BaseModel):
    action: Literal["tap", "swipe", "longpress", "text", "key", "wake"]
    x: int | None = None
    y: int | None = None
    x2: int | None = None
    y2: int | None = None
    duration_ms: int = Field(default=300, ge=1, le=60_000)
    text: str | None = None
    keycode: int | None = None


class ConfirmRequest(BaseModel):
    confirm: str = ""


class FlashRequest(BaseModel):
    partition: str = Field(pattern=r"^[a-zA-Z0-9_]+$")
    confirm: str = ""
