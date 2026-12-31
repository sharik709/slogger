# Slogger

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

## Run the viewer

```sh
pnpm install
pnpm app:dev          # dev window
pnpm app:build        # .app / .dmg in app/src-tauri/target/release/bundle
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

## Tests

```sh
pnpm py:test     # Python client (run on 3.9)
pnpm js:test     # JS client + Vue plugin
```

## Known limits

- **Browser line numbers** are positions in Vite's compiled output, so `.vue` lines may not match the
  source file. Source-map support isn't built yet.
- Uncaught errors in Node exit the process. `catchExceptions()` waits up to the send timeout before exiting.
- No auth on the endpoint. It is bound to localhost only, but CORS is open (`*`), so any web page open in your browser could post entries or send `clear_all` to a running viewer. Content is always rendered as text, never as HTML, so this can't become XSS. Don't port-forward the port.

## Roadmap ideas

Measure/timers, counters, pause/continue, notifications, open-in-editor, SQL/HTTP request watchers,
updating existing entries, source maps, and a packaged release.
