"""Slogger Python client: ``slog(value).color("red").label("db")``."""

from __future__ import annotations

import json
import os
import socket
import sys
import threading
import time
import traceback
import urllib.request
import uuid as _uuid
from functools import wraps
from types import TracebackType
from typing import Any, Dict, List, Optional, Type

from .serialize import to_node

__version__ = "0.1.0"

COLORS = ("green", "orange", "red", "purple", "blue", "gray")
_PKG_DIR = os.path.dirname(os.path.abspath(__file__))


_TRUTHY = ("1", "true", "yes", "on")


def _env_enabled() -> bool:
    """Opt-in: slog is a no-op unless ENABLE_SLOG is set to true/1/yes/on."""
    return os.environ.get("ENABLE_SLOG", "").strip().lower() in _TRUTHY


def _env_port() -> int:
    try:
        return int(os.environ.get("SLOGGER_PORT", "23600"))
    except ValueError:
        return 23600


class _Config:
    def __init__(self) -> None:
        self.host = os.environ.get("SLOGGER_HOST", "127.0.0.1")
        self.port = _env_port()
        self.enabled = _env_enabled()
        self.timeout = 0.5
        self.retry_after = 5.0  # seconds to stay quiet after the viewer was unreachable
        self.project: Optional[str] = None
        self._down_until = 0.0
        self._lock = threading.Lock()


config = _Config()


def configure(
    host: Optional[str] = None,
    port: Optional[int] = None,
    enabled: Optional[bool] = None,
    timeout: Optional[float] = None,
    project: Optional[str] = None,
) -> None:
    """Override connection settings (env vars SLOGGER_HOST / SLOGGER_PORT / ENABLE_SLOG also work)."""
    if host is not None:
        config.host = host
    if port is not None:
        config.port = int(port)
    if enabled is not None:
        config.enabled = enabled
    if timeout is not None:
        config.timeout = timeout
    if project is not None:
        config.project = project
    config._down_until = 0.0


def _send(request: Dict[str, Any]) -> bool:
    """POST one envelope. Never raises; backs off for a few seconds if the viewer is down."""
    if not config.enabled or time.monotonic() < config._down_until:
        return False
    try:
        body = json.dumps(request, default=str).encode("utf-8")
        req = urllib.request.Request(
            f"http://{config.host}:{config.port}/api/payloads",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=config.timeout) as resp:
            resp.read()
        return True
    except Exception:
        with config._lock:
            config._down_until = time.monotonic() + config.retry_after
        return False


def _origin() -> Optional[Dict[str, Any]]:
    """First stack frame outside this package = the caller's file:line."""
    try:
        frame = sys._getframe(1)
        while frame is not None:
            filename = os.path.abspath(frame.f_code.co_filename)
            if not filename.startswith(_PKG_DIR + os.sep):
                return {
                    "file": filename,
                    "line": frame.f_lineno,
                    "function": frame.f_code.co_name,
                    "hostname": socket.gethostname(),
                }
            frame = frame.f_back
    except Exception:
        pass
    return None


def _safe(method: Any) -> Any:
    """Skip the call when disabled and swallow any error, so slog can never break the host program."""

    @wraps(method)
    def wrapper(self: "Slog", *args: Any, **kwargs: Any) -> "Slog":
        if not config.enabled:
            return self
        try:
            method(self, *args, **kwargs)
        except Exception:
            pass
        return self

    return wrapper


class Slog:
    """One entry in the viewer. Each method sends a payload tagged with this entry's uuid."""

    def __init__(self) -> None:
        self.uuid = str(_uuid.uuid4())
        self._origin = _origin() if config.enabled else None

    # -- plumbing ---------------------------------------------------------
    def _payload(self, type_: str, content: Dict[str, Any]) -> "Slog":
        return self._send_payloads([{"type": type_, "content": content, "origin": self._origin}])

    def _send_payloads(self, payloads: List[Dict[str, Any]]) -> "Slog":
        meta: Dict[str, Any] = {"client": "python", "version": __version__}
        if config.project:
            meta["project"] = config.project
        _send({"uuid": self.uuid, "payloads": payloads, "meta": meta})
        return self

    # -- content ----------------------------------------------------------
    @_safe
    def log(self, *values: Any) -> "Slog":
        return self._payload("log", {"values": [to_node(v) for v in values]})

    @_safe
    def text(self, text: str) -> "Slog":
        return self._payload("text", {"text": str(text)})

    @_safe
    def table(self, value: Any) -> "Slog":
        return self._payload("table", {"value": to_node(value)})

    @_safe
    def exception(self, exc: BaseException) -> "Slog":
        return self._payload("exception", exception_content(type(exc), exc, exc.__traceback__))

    # -- modifiers --------------------------------------------------------
    @_safe
    def color(self, color: str) -> "Slog":
        if color not in COLORS:
            color = "gray"
        return self._payload("color", {"color": color})

    @_safe
    def label(self, label: str) -> "Slog":
        return self._payload("label", {"label": str(label)})

    @_safe
    def green(self) -> "Slog":
        return self.color("green")

    @_safe
    def orange(self) -> "Slog":
        return self.color("orange")

    @_safe
    def red(self) -> "Slog":
        return self.color("red")

    @_safe
    def purple(self) -> "Slog":
        return self.color("purple")

    @_safe
    def blue(self) -> "Slog":
        return self.color("blue")

    @_safe
    def gray(self) -> "Slog":
        return self.color("gray")

    # -- screens ----------------------------------------------------------
    @_safe
    def new_screen(self, name: str = "") -> "Slog":
        return self._payload("new_screen", {"name": str(name)})

    @_safe
    def clear_all(self) -> "Slog":
        return self._payload("clear_all", {})


def exception_content(
    exc_type: Type[BaseException], exc: BaseException, tb: Optional[TracebackType]
) -> Dict[str, Any]:
    frames = [
        {"file": os.path.abspath(f.filename), "line": f.lineno, "function": f.name, "code": f.line or None}
        for f in traceback.extract_tb(tb)
    ]
    return {"class": exc_type.__qualname__, "message": str(exc), "frames": frames}


def slog(*values: Any) -> Slog:
    """``slog(x, y)`` logs immediately; ``slog()`` returns an entry for ``.table()``, ``.text()``…"""
    s = Slog()
    if values:
        s.log(*values)
    return s


def catch_exceptions() -> None:
    """Send uncaught exceptions to Slogger (chains the existing sys.excepthook). No-op when disabled."""
    if not config.enabled:
        return
    previous = sys.excepthook

    def hook(exc_type: Type[BaseException], exc: BaseException, tb: Optional[TracebackType]) -> None:
        try:
            s = Slog()
            s._origin = None
            s._payload("exception", exception_content(exc_type, exc, tb)).red()
        except Exception:
            pass
        finally:
            previous(exc_type, exc, tb)

    sys.excepthook = hook
