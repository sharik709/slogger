# Slogger viewer

The desktop window that shows `slog(...)` output. Vue 3 frontend in `src/`, Tauri 2 shell in
`src-tauri/`. `src-tauri/src/server.rs` runs an axum server on `127.0.0.1:23600` (or `SLOGGER_PORT`)
that accepts payloads from the clients and forwards them to the window.

```sh
pnpm install          # from the repo root
pnpm app:dev          # dev window with hot reload
pnpm app:build        # bundles into src-tauri/target/release/bundle
```

Prebuilt binaries: [Releases](https://github.com/sharik709/slogger/releases/latest).
See the [root README](../README.md) for usage.
