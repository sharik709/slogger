## Install

**Viewer app** — download the file for your OS below:

| OS | File |
|---|---|
| macOS (Apple Silicon + Intel) | `Slogger_<version>_universal.dmg` |
| Windows | `Slogger_<version>_x64-setup.exe` or `.msi` |
| Linux | `.AppImage`, `.deb` or `.rpm` |

The builds are not signed by Apple or Microsoft yet:

- **macOS** — if macOS says the app *is damaged* or *can't be opened*, run `xattr -dr com.apple.quarantine /Applications/Slogger.app` once.
- **Windows** — on the SmartScreen prompt choose *More info → Run anyway*.

**Clients**: install from this release. They aren't published to PyPI or npm.

```sh
pip install https://github.com/sharik709/slogger/releases/download/<tag>/slogger-<version>-py3-none-any.whl
npm install https://github.com/sharik709/slogger/releases/download/<tag>/slogger-client-<version>.tgz
```

**Verify a download**: every file is listed in `SHA256SUMS.txt` and has a Sigstore-signed build provenance attestation:

```sh
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
gh attestation verify <file> --repo sharik709/slogger
```

Then run your code with `ENABLE_SLOG=true`. Full docs: [README](https://github.com/sharik709/slogger#readme).

