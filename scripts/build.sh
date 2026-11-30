#!/bin/sh
# Build the single-file `aui` binary. Usage: scripts/build.sh [target...]   (default: linux-x64)
# Targets: linux-x64 linux-arm64 darwin-arm64 darwin-x64
set -e
cd "$(dirname "$0")/.."
# the binary embeds this bun; `aui check` runs its built-in `bun check` (bun ≥ 1.4), so refuse an older one
case "$(bun --version)" in 0.*|1.[0-3].*) echo "scripts/build.sh: bun $(bun --version) has no 'bun check' (aui check needs bun >= 1.4); put a newer bun first on PATH" >&2; exit 1 ;; esac
rm -rf build/dts
./node_modules/.bin/tsc -p tsconfig.types.json
bun scripts/gen-types.ts
mkdir -p dist
[ $# -eq 0 ] && set -- linux-x64
for t in "$@"; do
  out=dist/aui-$t
  bun build --compile --minify --sourcemap=inline --target=bun-$t src/cli.ts --outfile "$out"
  echo "built $out ($(du -h "$out" | cut -f1))"
done
[ -f dist/aui-linux-x64 ] && cp dist/aui-linux-x64 dist/aui || true
