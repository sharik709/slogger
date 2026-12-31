import dataclasses
import datetime
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

import slogger
from slogger import slog, to_node
from slogger.serialize import MAX_DEPTH, MAX_ITEMS


# ---------------------------------------------------------------- serializer
def test_scalars():
    assert to_node(None) == {"t": "null"}
    assert to_node(True) == {"t": "bool", "v": True}
    assert to_node(42) == {"t": "num", "v": "42", "kind": "int"}
    assert to_node(10**30)["v"] == str(10**30)
    assert to_node(1.5) == {"t": "num", "v": "1.5", "kind": "float"}
    assert to_node(float("nan"))["v"] == "nan"
    assert to_node("hi") == {"t": "str", "v": "hi"}


def test_matches_log_fixture_shape():
    node = to_node({"id": 42, "tags": ["a", True, None]})
    assert node == {
        "t": "dict",
        "cls": "dict",
        "entries": [
            [{"t": "str", "v": "id"}, {"t": "num", "v": "42", "kind": "int"}],
            [{"t": "str", "v": "tags"}, {"t": "list", "cls": "list", "items": [{"t": "str", "v": "a"}, {"t": "bool", "v": True}, {"t": "null"}]}],
        ],
    }


def test_circular_and_depth():
    a = []
    a.append(a)
    assert to_node(a)["items"][0] == {"t": "circular", "cls": "list"}

    deep = cur = {}
    for _ in range(MAX_DEPTH + 3):
        cur["x"] = {}
        cur = cur["x"]
    node = to_node(deep)
    for _ in range(MAX_DEPTH):
        node = node["entries"][0][1]
    assert node["t"] == "maxdepth"


def test_shared_reference_is_not_circular():
    shared = [1]
    node = to_node([shared, shared])
    assert [i["t"] for i in node["items"]] == ["list", "list"]


def test_truncation():
    node = to_node(list(range(MAX_ITEMS + 5)))
    assert len(node["items"]) == MAX_ITEMS and node["more"] == 5


def test_objects():
    @dataclasses.dataclass
    class User:
        name: str
        age: int

    class Plain:
        def __init__(self):
            self.a = 1

    assert to_node(User("x", 3))["cls"].endswith("User")
    assert to_node(User("x", 3))["entries"][1][1]["v"] == "3"
    assert to_node(Plain())["entries"] == [[{"t": "str", "v": "a"}, {"t": "num", "v": "1", "kind": "int"}]]
    assert to_node(datetime.date(2024, 1, 2))["t"] == "repr"
    assert to_node(len)["t"] == "fn"
    assert to_node(lambda: 1)["t"] == "fn"
    assert to_node(b"abc") == {"t": "repr", "cls": "bytes", "v": "b'abc'"}
    assert to_node({1, 2})["cls"] == "set"
    import fractions, pathlib, uuid
    for v in (uuid.uuid4(), pathlib.Path("/x"), fractions.Fraction(1, 3)):
        assert to_node(v)["t"] == "repr", v


def test_repr_failure_does_not_raise():
    class Bad:
        __slots__ = ()

        def __repr__(self):
            raise RuntimeError("nope")

    assert to_node(Bad())["t"] == "repr"


# ---------------------------------------------------------------- transport
@pytest.fixture()
def server():
    received = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            n = int(self.headers["Content-Length"])
            received.append(json.loads(self.rfile.read(n)))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok":true}')

        def log_message(self, *a):
            pass

    httpd = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    slogger.configure(host="127.0.0.1", port=httpd.server_address[1], enabled=True)
    yield received
    httpd.shutdown()


def test_log_color_label_share_uuid(server):
    s = slog("hello", {"a": 1}).color("red").label("db")
    assert len(server) == 3
    assert {r["uuid"] for r in server} == {s.uuid}
    log = server[0]["payloads"][0]
    assert log["type"] == "log" and len(log["content"]["values"]) == 2
    assert log["origin"]["file"].endswith("test_slogger.py")
    assert log["origin"]["function"] == "test_log_color_label_share_uuid"
    assert server[1]["payloads"][0]["content"] == {"color": "red"}
    assert server[0]["meta"]["client"] == "python"


def test_exception(server):
    try:
        raise ValueError("bad input")
    except ValueError as e:
        slog().exception(e)
    c = server[0]["payloads"][0]["content"]
    assert c["class"] == "ValueError" and c["message"] == "bad input"
    assert c["frames"][-1]["function"] == "test_exception"


def test_viewer_down_never_raises_and_backs_off():
    slogger.configure(host="127.0.0.1", port=1, enabled=True)  # nothing listens on port 1
    t0 = time.monotonic()
    slog("x")
    for _ in range(100):
        slog("y")
    assert time.monotonic() - t0 < 2  # one failed connect, then backoff skips the rest


# ---------------------------------------------------------------- ENABLE_SLOG gate
@pytest.mark.parametrize("value,expected", [
    (None, False), ("", False), ("false", False), ("0", False), ("nope", False),
    ("true", True), ("TRUE", True), ("1", True), ("yes", True), ("on", True),
])
def test_enable_slog_env(monkeypatch, value, expected):
    from slogger.client import _Config
    if value is None:
        monkeypatch.delenv("ENABLE_SLOG", raising=False)
    else:
        monkeypatch.setenv("ENABLE_SLOG", value)
    assert _Config().enabled is expected


def test_bad_port_env_does_not_crash(monkeypatch):
    from slogger.client import _Config
    monkeypatch.setenv("SLOGGER_PORT", "not-a-port")
    assert _Config().port == 23600


def test_disabled_sends_nothing(server):
    slogger.configure(enabled=False)
    s = slog("secret", {"a": 1}).red().label("x")
    slog().table({"a": 1}).text("t").new_screen("n").clear_all()
    assert server == []
    assert s._origin is None  # no stack walk when disabled


def test_disabled_catch_exceptions_leaves_hook(monkeypatch):
    import sys
    slogger.configure(enabled=False)
    before = sys.excepthook
    slogger.catch_exceptions()
    assert sys.excepthook is before


def test_serializer_error_never_raises(server, monkeypatch):
    import slogger.client as client
    def boom(_v):
        raise RuntimeError("boom")
    monkeypatch.setattr(client, "to_node", boom)
    s = slog("x").red()  # log() fails internally, color still sent
    assert isinstance(s, slogger.Slog)
    assert [r["payloads"][0]["type"] for r in server] == ["color"]
