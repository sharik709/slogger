# slogger (Python client)

Send debug output from Python to the [Slogger](https://github.com/sharik709/slogger) desktop viewer,
a Ray-style debug window. Stdlib only, Python ≥ 3.9.

```sh
python -m pip install "slogger @ git+https://github.com/sharik709/slogger#subdirectory=clients/python"
```

```python
from slogger import slog, catch_exceptions

slog("hello", {"a": 1}, user)            # dicts, dataclasses, objects, sets…
slog(order).red().label("checkout")
slog().table({"host": "db-1", "ms": 12})
catch_exceptions()                       # report uncaught exceptions
```

Calls are no-ops until you set `ENABLE_SLOG=true` (or call `configure(enabled=True)`), so leftover
`slog` calls are safe to ship. You also need the viewer app running:
[download it](https://github.com/sharik709/slogger/releases/latest).

Full docs: <https://github.com/sharik709/slogger#readme>
