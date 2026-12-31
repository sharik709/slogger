# Slogger wire protocol (v1)

Clients send debug output to the Slogger viewer over plain HTTP on localhost.

- Endpoint: `POST http://127.0.0.1:23600/api/payloads`
- Health: `GET http://127.0.0.1:23600/api/health` → `{"ok":true,"app":"slogger","protocol":1}`
- Body: JSON. Clients may send `Content-Type: text/plain` (browser clients do, to skip the CORS preflight); the server parses the body as JSON regardless.
- Host/port override in every client: `SLOGGER_HOST`, `SLOGGER_PORT` (env), or client config. The viewer reads `SLOGGER_PORT` too.

Clients **must never break the host program**: short timeout (~500 ms), swallow every error.

## Request envelope

```json
{
  "uuid": "6f1c...",
  "payloads": [ { "type": "log", "content": { ... }, "origin": { ... } } ],
  "meta": { "client": "python", "version": "0.1.0", "project": "optional name" }
}
```

`uuid` identifies one **entry** in the viewer. Calling `slog(x)` creates an entry; chained modifiers
(`.color("red")`, `.label("x")`) send further requests **with the same uuid**. The viewer merges by uuid
and must tolerate modifiers arriving before the entry content.

`origin` (optional on every payload): `{ "file": str, "line": int, "function": str|null, "hostname": str|null }`.

## Payload types

| type          | content                                                                 |
|---------------|-------------------------------------------------------------------------|
| `log`         | `{ "values": [Node, ...] }`                                              |
| `text`        | `{ "text": str }` — shown verbatim, never as HTML                       |
| `table`       | `{ "value": Node }` — a `dict`/`list` Node rendered as a two-column table |
| `exception`   | `{ "class": str, "message": str, "frames": [{ "file", "line", "function", "code"? }] }` (innermost frame **last**) |
| `color`       | `{ "color": "green"\|"orange"\|"red"\|"purple"\|"blue"\|"gray" }`        |
| `label`       | `{ "label": str }`                                                      |
| `new_screen`  | `{ "name": str }` — starts a new screen (older entries stay reachable)  |
| `clear_all`   | `{}` — wipes everything                                                 |

## Value tree (`Node`)

Values are serialized client-side into a typed tree so the viewer can render collapsible dumps.

| `t`         | fields                                       | notes |
|-------------|----------------------------------------------|-------|
| `str`       | `v: str`, `more?: int`                       | `more` = chars cut off |
| `num`       | `v: str`, `kind: "int"\|"float"\|"bigint"`   | string so big ints survive |
| `bool`      | `v: bool`                                    | |
| `null`      | —                                            | Python `None`, JS `null` |
| `undefined` | —                                            | JS only |
| `list`      | `cls: str`, `items: [Node]`, `more?: int`    | list/tuple/set/Array/Set |
| `dict`      | `cls: str`, `entries: [[Node, Node]]`, `more?: int` | dict/Map/plain object/class instance; keys are Nodes |
| `fn`        | `v: str`                                     | function name |
| `circular`  | `cls: str`                                   | already on the current path |
| `maxdepth`  | `cls: str`                                   | depth limit hit |
| `repr`      | `cls: str`, `v: str`                         | anything else: dates, bytes, symbols, DOM nodes… |

Limits (client defaults): depth 6, 100 items per container, 10 000 chars per string.

See `fixtures/` for canonical examples; both clients are tested against these shapes.
