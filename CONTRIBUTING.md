# Contributing

## Layout

| Path | What it is |
|---|---|
| `app/` | Viewer: Vue 3 UI (`src/`) and the Tauri 2 shell + axum HTTP server (`src-tauri/`) |
| `clients/python/` | Python client, stdlib only |
| `clients/js/` | `slogger-client` for Node, browsers and Vue (`slogger-client/vue`) |
| `protocol/` | Wire format spec and JSON fixtures shared by the clients' tests |
| `examples/` | Python, Node and Vue demos |

## Setup

Requirements: Node ≥ 20.19, pnpm 10 (`corepack enable` picks the pinned version), Rust stable, and
[uv](https://docs.astral.sh/uv/). On Linux, also the
[Tauri system packages](https://v2.tauri.app/start/prerequisites/#linux).

```sh
pnpm install
pnpm app:dev
```

## Before opening a PR

```sh
pnpm js:test
pnpm py:test
pnpm --filter slogger-app build
(cd app/src-tauri && cargo clippy --all-targets && cargo test)
```

CI runs the same checks on every push and pull request.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/):
`feat(app): …`, `fix(python): …`, `docs: …`, `ci: …`.

If you change the wire format, update `protocol/README.md` and the fixtures in `protocol/fixtures/`
so both clients keep testing against the same examples.

## Cutting a release

1. Bump the version to the same value in all five places:
   - `app/src-tauri/tauri.conf.json`
   - `app/src-tauri/Cargo.toml` (then run `cargo check` so `Cargo.lock` updates)
   - `app/package.json`
   - `clients/js/package.json`
   - `clients/python/pyproject.toml`
2. Commit as `chore(release): vX.Y.Z` and push to `main`.
3. Tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. The **Release** workflow checks the versions match the tag, then builds:
   - the viewer for macOS (universal `.dmg`), Windows (`.exe`, `.msi`) and Linux (`.AppImage`, `.deb`, `.rpm`)
   - the Python wheel + sdist and the npm tarball for the clients (these are only distributed via
     releases, never published to PyPI or npm)

   Everything is attached to a **draft** release with auto-generated notes. A final job fails the
   run if any expected file is missing, then adds `SHA256SUMS.txt` and a signed build provenance
   attestation for every file.

   If a build fails, fix it on `main` and re-run from *Actions → Release → Run workflow* with the
   tag. The run builds from the tagged commit, so a fix to app code needs a new version and tag.
   The existing draft is reused and its files are replaced.
5. Check the draft on the [Releases page](https://github.com/sharik709/slogger/releases), edit the
   notes if needed, and click **Publish**.
