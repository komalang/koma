# Building the Marketplace candidate

Use the Node version pinned by the language checkout. Start with a clean
checkout of the reviewed, separated Koma language repository at the approved
language SHA. Use its independent root lockfile and the extension's lockfile.
The reviewed renderer is in `packages/koma/src/` in both repositories.

```sh
export KOMA_LANGUAGE_CHECKOUT=/absolute/path/to/separated-koma
export KOMA_LANGUAGE_SHA="$(git -C "$KOMA_LANGUAGE_CHECKOUT" rev-parse HEAD)"
npm ci --prefix "$KOMA_LANGUAGE_CHECKOUT"
npm ci --prefix extensions/vscode/marketplace
npm run --prefix extensions/vscode/marketplace typecheck
npm run --prefix extensions/vscode/marketplace build
npm test --prefix extensions/vscode/marketplace
npm run --prefix extensions/vscode/marketplace package:vsix -- --out /absolute/path/to/koma.vsix
node extensions/vscode/marketplace/scripts/audit-vsix.mjs /absolute/path/to/koma.vsix
```

The archive records the extension SHA, the language SHA and the public source
layout. VSCE uses the extension commit time for reproducible archive
timestamps. Both bundle graphs reject installed `@komalang/*` packages and
other source copies. The preview uses the authored renderer, its public text
fonts and notices. The host reads bounded resources through the CLI's readers.

For a local rehearsal with the monorepo, use its clean pinned checkout and set
`KOMA_LOCAL_REHEARSAL=1` for typecheck, build, packaging and audit. Write the
archive to a path ending in `.rehearsal.vsix`. The build stamp identifies the
monorepo rehearsal and the public workflow rejects that stamp.

The separated embed also draws slides. Its frame message accepts document
text and a base URL, while this Webview supplies a bounded image map and
a local theme snapshot through the host. Reusing the renderer directly keeps
those paths local and avoids serving an embed editor or a second frame.

`npm test` bundles the tested `src/` modules against the same language source. Its
browser check of the built Webview (`test/webview.test.mjs`) uses Playwright Chromium from
`KOMA_LANGUAGE_CHECKOUT`, and its PDF checks use a local Chrome, Chromium or Edge (or
`KOMA_CHROMIUM_EXECUTABLE_PATH`); each is skipped when its browser is missing. PDF export in the
extension prints the Webview's print HTML with that local browser; HTML and PowerPoint are drawn
in the Webview with the renderer's export pipeline. After a build, `node scripts/screencast.mjs`
re-records `media/preview.gif` from the built Webview (needs ffmpeg).

For a windowless Apple Silicon smoke check, run
`test/run-headless-smoke.sh /absolute/path/to/koma.vsix /absolute/path/to/vscode-server-darwin-arm64-web`
from this directory. Use the official VS Code Server 1.149.0 build and install
Playwright Chromium for the version locked in `KOMA_LANGUAGE_CHECKOUT`. The
test launches a fresh, loopback-only server, installs
only the candidate, and serves its stock Webview shell from local files.
It accepts the VS Code Server terms for local tests. Desktop VS Code GUI
acceptance can use the same VSIX with separate user-data and extension folders.
