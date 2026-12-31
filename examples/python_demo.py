"""Run: cd clients/python && ENABLE_SLOG=true uv run python ../../examples/python_demo.py"""
from dataclasses import dataclass
from datetime import datetime

from slogger import slog


@dataclass
class User:
    name: str
    roles: list
    created: datetime


def main():
    slog().new_screen("Python demo")
    slog("Hello from Python", 42, 3.14, None, True).label("scalars")
    slog({"user": User("ada", ["admin", "dev"], datetime(2026, 1, 1)), "nested": {"a": [1, 2, {"b": (3, 4)}]}}).blue()
    slog().table({"host": "db-1", "latency_ms": 12.5, "ok": True}).label("table").green()
    slog().text("plain text\nwith newlines")
    try:
        {}["missing"]
    except KeyError as e:
        slog().exception(e).red()


if __name__ == "__main__":
    main()
