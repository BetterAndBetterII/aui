#!/bin/sh
# Build, install the binary into ~/.local/bin, link the skill into every agent skills dir (scripts/link-skill.sh), and
# restart a running `aui serve`.
#   scripts/install-local.sh [skills-dir...]     (default: every agent skills dir on this machine)
# The restart relies on a supervisor loop (contrib/aui-serve-loop.sh) bringing `aui serve` back.
set -e
cd "$(dirname "$0")/.."
scripts/build.sh >/dev/null
install -m 755 dist/aui "$HOME/.local/bin/aui"
scripts/link-skill.sh "$@"
if aui list >/dev/null 2>&1; then
  aui stop --server >/dev/null
  i=0
  until aui list >/dev/null 2>&1 || [ $i -ge 30 ]; do sleep 1; i=$((i + 1)); done
fi
echo "installed $(aui version) → $HOME/.local/bin/aui"
aui list 2>/dev/null | grep -c '\[running\]' | sed 's/^/pages running: /'
