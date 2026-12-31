# Slogger

[![CI](https://github.com/sharik709/slogger/actions/workflows/ci.yml/badge.svg)](https://github.com/sharik709/slogger/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/sharik709/slogger?include_prereleases&sort=semver)](https://github.com/sharik709/slogger/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A Ray-style debug viewer. Call `slog(x)` from Python, Node or a Vue app, and the value appears in a
desktop window. You don't need to dig through terminal output or browser consoles.

```
 your app ──slog(x)──▶ POST http://127.0.0.1:23600/api/payloads ──▶ Slogger (Tauri) window
```

| Part                 | Path              | Stack |
|----------------------|-------------------|-------|
| Viewer app           | `app/`            | Tauri 2 (Rust + axum HTTP server) + Vue 3 |
| Python client        | `clients/python/` | stdlib only, Python ≥ 3.9 |
| JS / Node / Vue client | `clients/js/`   | `slogger-client`, `slogger-client/vue`; Node ≥ 18 + browsers |
| Wire protocol        | `protocol/`       | JSON envelopes + typed value tree, with fixtures |
| Demos                | `examples/`       | Python, Node and Vue demos |

## Install

### 1. The viewer app

Download the latest build from **[Releases](https://github.com/sharik709/slogger/releases/latest)**:

| OS | File |
|---|---|
| macOS (Apple Silicon + Intel) | `Slogger_<version>_universal.dmg` |
| Windows 10/11 | `Slogger_<version>_x64-setup.exe` (or `.msi`) |
| Linux | `.AppImage` (any distro), `.deb` (Debian/Ubuntu) or `.rpm` (Fedora) |

The builds aren't signed with an Apple or Microsoft certificate yet, so the OS will warn on first launch:

- **macOS**: if it says *"Slogger is damaged"* or *"can't be opened"*, move it to Applications and run
  `xattr -dr com.apple.quarantine /Applications/Slogger.app` once.
- **Windows**: on the SmartScreen prompt click *More info → Run anyway*.
- **Linux AppImage**: `chmod +x Slogger_*.AppImage && ./Slogger_*.AppImage`.

### 2. A client in your project

```sh
# Python (≥ 3.9) — from GitHub
python -m pip install "slogger @ git+https://github.com/sharik709/slogger#subdirectory=clients/python"
# or the wheel attached to a release
python -m pip install https://github.com/sharik709/slogger/releases/download/v0.1.0/slogger-0.1.0-py3-none-any.whl

# JavaScript / Node / Vue — the tarball attached to a release
npm install https://github.com/sharik709/slogger/releases/download/v0.1.0/slogger-client-0.1.0.tgz
```

Swap `0.1.0` for the [latest version](https://github.com/sharik709/slogger/releases/latest).
The clients are installed from GitHub or the release files only. They aren't published to PyPI or npm.

### Verify a download

Each release has a `SHA256SUMS.txt`, and every file in it has a build provenance attestation signed
through GitHub/Sigstore. The attestation proves the file was built by this repo's release workflow
from the tagged commit.

```sh
shasum -a 256 -c SHA256SUMS.txt --ignore-missing          # on Linux: sha256sum -c
gh attestation verify Slogger_0.1.0_universal.dmg --repo sharik709/slogger
```

The apps are not signed with an Apple Developer ID or a Windows code-signing certificate, which is
why macOS and Windows warn on first launch. The macOS app is ad-hoc signed.

### 3. Turn it on

```sh
ENABLE_SLOG=true python app.py
```

```python
from slogger import slog
slog("hello", {"a": 1})        # appears in the Slogger window
```

The viewer listens on `127.0.0.1:23600` only. Ray uses 23517, so the two can run side by side.
Set `SLOGGER_PORT=…` to use a different port. If the port is already taken, the window shows a banner
instead of crashing.

## Enabling (opt-in)

Every client is **off by default**. `slog(...)` is a silent no-op until you set `ENABLE_SLOG=true`,
so code with leftover `slog` calls is safe to ship. When it's off, the client makes no network
calls, doesn't walk the stack or serialize values, and installs no error hooks.

```sh
ENABLE_SLOG=true python app.py          # also accepts 1 / yes / on
ENABLE_SLOG=true node app.mjs
```

Browsers have no env, so turn it on in code, usually from a build-time flag:

```js
app.use(SloggerPlugin, { enabled: import.meta.env.VITE_ENABLE_SLOG === "true" });
// or: configure({ enabled: import.meta.env.DEV })   or: globalThis.ENABLE_SLOG = true before import
```

`configure(enabled=...)` / `configure({ enabled })` overrides the env var.

If the client package is a dev-only dependency, it won't be installed in production and the import
itself will fail. Either ship it as a normal dependency (it's tiny and inert when disabled) or guard
the import:

```python
try:
    from slogger import slog
except ImportError:  # production without slogger installed
    class _Noop:
        def __getattr__(self, _): return lambda *a, **k: self
        def __call__(self, *a, **k): return self
    slog = _Noop()
```

## Python

See [Install](#2-a-client-in-your-project). When working on slogger itself, install the client editable:

```sh
# use the same interpreter you run your code with (bare `pip` may belong to another Python)
python -m pip install -e clients/python      # inside your project's venv
# or, in a uv project:  uv add --editable /path/to/slogger/clients/python
```

```python
from slogger import slog, configure, catch_exceptions

slog("hello", {"a": 1}, user)                  # any values: dicts, dataclasses, objects, sets…
slog(order).red().label("checkout")            # colors: green orange red purple blue gray
slog().table({"host": "db-1", "ms": 12})
slog().text("raw text")
try: ...
except Exception as e: slog().exception(e)
slog().new_screen("request #2")                # start a fresh screen
slog().clear_all()
catch_exceptions()                             # report uncaught exceptions (chains sys.excepthook)
configure(host="127.0.0.1", port=23600, enabled=True, project="api")
```

## JavaScript / Node

```js
import { slog, catchExceptions, configure, flush } from "slogger-client";

slog("hello", { a: 1 }).purple().label("node");
slog().table(obj); slog().exception(err); slog().newScreen("step 2"); slog().clearAll();
catchExceptions();   // Node: report the error, print it, then exit(1) like Node's default
await flush();       // in short scripts, wait for in-flight sends before exit
```

## Vue

```js
import { SloggerPlugin } from "slogger-client/vue";
app.use(SloggerPlugin, { project: "my-app", catchWindowErrors: true });
```

```vue
<script setup>
import { slog } from "slogger-client/vue";
slog("state", reactiveForm, someRef).blue();   // proxies are unwrapped and refs show their .value
</script>
<template><button @click="$slog().table(form)">dump</button></template>
```

The plugin chains any existing `app.config.errorHandler` and still logs to the console. Each error is
sent red and labelled `<Component> info`.

## Config (all clients)

| Env var | Default | |
|---|---|---|
| `SLOGGER_HOST` | `127.0.0.1` | |
| `SLOGGER_PORT` | `23600` | the viewer reads it too |
| `ENABLE_SLOG` | unset (off) | `true`/`1`/`yes`/`on` turns slog on; anything else keeps every call a no-op |

In the browser there is no env, so use `configure({ enabled })`, the plugin's `enabled` option, or `globalThis.ENABLE_SLOG`.

**Clients never break the host app.** Sends time out after 500 ms and swallow errors. After a failed
send, clients stay quiet for 5 s, so a closed viewer costs nothing.

## Viewer features (MVP)

- Collapsible value trees, with class names, cycle detection and truncation markers
- Color stripes and labels, plus filtering by color
- Full-text search
- Screens: `new_screen` opens a tab, and older screens stay reachable
- `file:line` for every call. Hover to see the function name; click to copy the path.
- Tables, and exceptions with stack frames. Library and internal frames are dimmed.
- Backlog replay: anything sent before the window finished loading still shows up

## Development

Needs Node ≥ 20.19 with pnpm 10, Rust stable, and [uv](https://docs.astral.sh/uv/) for the Python client.
On Linux also install the [Tauri system packages](https://v2.tauri.app/start/prerequisites/#linux).

```sh
pnpm install
pnpm app:dev      # run the viewer with hot reload
pnpm app:build    # bundle into app/src-tauri/target/release/bundle
pnpm py:test      # Python client tests
pnpm js:test      # JS client + Vue plugin tests
pnpm demo:vue     # Vue demo app
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the project layout and how releases are cut.

## Known limits

- **Browser line numbers** are positions in Vite's compiled output, so `.vue` lines may not match the
  source file. Source-map support isn't built yet.
- Uncaught errors in Node exit the process. `catchExceptions()` waits up to the send timeout before exiting.
- No auth on the endpoint. It is bound to localhost only, but CORS is open (`*`), so any web page open in your browser could post entries or send `clear_all` to a running viewer. Content is always rendered as text, never as HTML, so this can't become XSS. Don't port-forward the port.

## Roadmap ideas

Measure/timers, counters, pause/continue, notifications, open-in-editor, SQL/HTTP request watchers,
updating existing entries, source maps, and Apple/Windows code-signed builds.

## License

[MIT](LICENSE)
