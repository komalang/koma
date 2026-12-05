#!/bin/bash
set -euo pipefail

extension=$(cd "$(dirname "$0")/.." && pwd)
archive=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
server=$(cd "$2" && pwd)
probe=$(mktemp -d "${TMPDIR:-/tmp}/koma-vsix-headless.XXXXXX")
printf 'Isolated VS Code evidence at %s\n' "$probe"
mkdir -p "$probe/profile" "$probe/docs" "$probe/extensions"
if [[ "${KOMA_PREVIEW_SMOKE_APPEARANCE:-light}" == dark ]]; then
  mkdir -p "$probe/docs/.vscode"
  printf '{"workbench.colorTheme":"Dark 2026","window.autoDetectColorScheme":false}\n' > "$probe/docs/.vscode/settings.json"
fi
cat > "$probe/docs/fictional.koma" <<'KOMA'
===
fictional-setting: true
theme: report
===

; Fictional syntax
[title: Fictional slide]
[main:
  A local picture and $x^2$.
  [image src="figure.svg":]
]

+++

[title: Fictional second]
[main: A separate page.]
KOMA
printf '[tit\n' > "$probe/docs/completion.koma"
cat > "$probe/docs/figure.svg" <<'SVG'
<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><circle cx="80" cy="45" r="29" fill="#186cc1"/></svg>
SVG
node -e 'require("node:fs").writeFileSync(process.argv[1], require("node:crypto").randomBytes(24).toString("hex"), { mode: 0o600 })' "$probe/token"
cat > "$probe/no-komadocs.sb" <<'POLICY'
(version 1)
(allow default)
(deny file-read* (subpath "/Applications/KomaDocs.app") (subpath "/Applications/Koma.app"))
(deny process-exec (subpath "/Applications/KomaDocs.app") (subpath "/Applications/Koma.app"))
POLICY
if sandbox-exec -f "$probe/no-komadocs.sb" ls -d /Applications/KomaDocs.app >/dev/null 2>&1; then
  echo 'KomaDocs is visible to the isolated process.' >&2
  exit 1
fi
flags=(--server-data-dir "$probe/profile" --extensions-dir "$probe/extensions")
sandbox-exec -f "$probe/no-komadocs.sb" "$server/bin/code-server" "${flags[@]}" \
  --install-extension "$archive"
installed=$(sandbox-exec -f "$probe/no-komadocs.sb" "$server/bin/code-server" "${flags[@]}" \
  --list-extensions --show-versions)
test "$installed" = 'komalang.koma@0.1.1'
printf 'Installed extensions: %s\n' "$installed"
"$server/bin/code-server" --version

sandbox-exec -f "$probe/no-komadocs.sb" "$server/node" "$server/out/server-main.js" "${flags[@]}" \
  --host 127.0.0.1 --port 0 --telemetry-level off --reconnection-grace-time 1 \
  --connection-token-file "$probe/token" --accept-server-license-terms \
  > "$probe/server.log" 2>&1 &
pid=$!
stop() {
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  rm -f "$probe/token"
}
trap stop EXIT
port=''
for attempt in {1..60}; do
  port=$(sed -n 's/^Extension host agent listening on \([0-9][0-9]*\).*$/\1/p' "$probe/server.log" | head -1)
  if test -n "$port"; then break; fi
  kill -0 "$pid"
  sleep 0.2
done
test -n "$port"
node "$extension/test/headless-smoke.mjs" "http://127.0.0.1:$port" "$probe/docs" "$probe/token" "$server"
