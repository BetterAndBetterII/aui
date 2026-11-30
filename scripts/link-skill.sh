#!/bin/sh
# Link this repo's skills/aui into every agent skills directory on this machine, so each agent always reads the
# skill as it is in the repo (no copies to go stale).
#   scripts/link-skill.sh [skills-dir...]
# Default targets (only those whose parent exists): ~/.claude/skills, every Claude Code profile under
# ~/.config/claude-code/profiles/*/skills, ~/.codex/skills, ~/.agents/skills.
# An existing real directory named aui is moved aside to /tmp/aui-skill-backup-<time>/ first (never deleted).
set -e
src=$(cd "$(dirname "$0")/../skills/aui" && pwd)
if [ $# -eq 0 ]; then
  set -- "$HOME/.claude/skills" "$HOME/.codex/skills" "$HOME/.agents/skills"
  for p in "$HOME"/.config/claude-code/profiles/*/; do [ -d "$p" ] && set -- "$@" "${p}skills"; done
fi
backup=/tmp/aui-skill-backup-$(date +%Y%m%d-%H%M%S)
for dir in "$@"; do
  [ -d "$(dirname "$dir")" ] || continue
  mkdir -p "$dir"
  dst="$dir/aui"
  if [ -L "$dst" ]; then
    [ "$(readlink "$dst")" = "$src" ] && { echo "ok      $dst"; continue; }
    ln -sfn "$src" "$dst"
  elif [ -e "$dst" ]; then
    mkdir -p "$backup/$(echo "$dir" | tr / _)"
    mv "$dst" "$backup/$(echo "$dir" | tr / _)/"
    ln -s "$src" "$dst"
    echo "moved old copy to $backup"
  else
    ln -s "$src" "$dst"
  fi
  echo "linked  $dst -> $src"
done
