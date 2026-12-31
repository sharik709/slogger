# slogger-client

Send debug output from Node, the browser and Vue to the [Slogger](https://github.com/sharik709/slogger)
desktop viewer, a Ray-style debug window.

```sh
npm install https://github.com/sharik709/slogger/releases/download/v0.1.0/slogger-client-0.1.0.tgz
```

```js
import { slog, catchExceptions, flush } from "slogger-client";

slog("hello", { a: 1 }).purple().label("node");
slog().table(obj);
catchExceptions();
await flush();          // in short scripts
```

Vue:

```js
import { SloggerPlugin } from "slogger-client/vue";
app.use(SloggerPlugin, { enabled: import.meta.env.DEV, catchWindowErrors: true });
```

Calls are no-ops until enabled (`ENABLE_SLOG=true` in Node, `configure({ enabled: true })` or the
plugin's `enabled` option in the browser). You also need the viewer app running:
[download it](https://github.com/sharik709/slogger/releases/latest).

Full docs: <https://github.com/sharik709/slogger#readme>
