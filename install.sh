#!/bin/sh
# Install the aui binary from GitHub Releases.
#
#   curl -fsSL https://raw.githubusercontent.com/BetterAndBetterII/aui/master/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/BetterAndBetterII/aui/master/install.sh | sh -s -- --skill
#
# Options:
#   --version vX.Y.Z   install this release instead of the latest            (env AUI_VERSION)
#   --dir DIR          where to put the binary, default ~/.local/bin           (env AUI_INSTALL_DIR)
#   --skill            also install the aui Agent skill into the usual agent skills dirs that exist:
#                      ~/.claude/skills, ~/.codex/skills, ~/.agents/skills, ~/.config/claude-code/profiles/*/skills
#   --skill-dir DIR    install the skill into DIR/aui (repeatable; implies --skill, replaces the default list)
#   --no-verify        skip the SHA-256 check (not recommended)
#
# Supported: Linux x64 / arm64, macOS arm64 / x64. Needs curl or wget, tar, and sha256sum or shasum.
set -eu

REPO=${AUI_REPO:-BetterAndBetterII/aui}
version=${AUI_VERSION:-latest}
dir=${AUI_INSTALL_DIR:-$HOME/.local/bin}
skill=0
skill_dirs=""
verify=1

say() { printf '%s\n' "$*"; }
die() { printf 'install.sh: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --version) [ $# -ge 2 ] || die "--version needs a value"; version=$2; shift 2 ;;
    --version=*) version=${1#*=}; shift ;;
    --dir) [ $# -ge 2 ] || die "--dir needs a value"; dir=$2; shift 2 ;;
    --dir=*) dir=${1#*=}; shift ;;
    --skill) skill=1; shift ;;
    --skill-dir) [ $# -ge 2 ] || die "--skill-dir needs a value"; skill=1; skill_dirs="$skill_dirs
$2"; shift 2 ;;
    --skill-dir=*) skill=1; skill_dirs="$skill_dirs
${1#*=}"; shift ;;
    --no-verify) verify=0; shift ;;
    -h|--help) say "usage: install.sh [--version vX.Y.Z] [--dir DIR] [--skill] [--skill-dir DIR]... [--no-verify]"; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
done

case "$(uname -s)" in
  Linux) os=linux ;;
  Darwin) os=darwin ;;
  *) die "unsupported OS: $(uname -s) (Linux and macOS only)" ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) die "unsupported CPU: $(uname -m) (x64 and arm64 only)" ;;
esac
# an x64 shell under Rosetta on Apple silicon: prefer the native binary
if [ "$os" = darwin ] && [ "$arch" = x64 ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then arch=arm64; fi
target=$os-$arch
asset=aui-$target

if [ "$version" = latest ]; then base=https://github.com/$REPO/releases/latest/download
else
  case "$version" in v*) ;; *) version=v$version ;; esac
  base=https://github.com/$REPO/releases/download/$version
fi
base=${AUI_DOWNLOAD_BASE:-$base}   # a mirror holding the same release files (testing, air-gapped installs)

if command -v curl >/dev/null 2>&1; then fetch() { curl -fsSL --retry 3 -o "$2" "$1"; }
elif command -v wget >/dev/null 2>&1; then fetch() { wget -q -O "$2" "$1"; }
else die "need curl or wget"; fi

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else die "need sha256sum or shasum to verify the download (or pass --no-verify)"; fi
}

tmp=$(mktemp -d 2>/dev/null || mktemp -d -t aui-install)
trap 'rm -rf "$tmp"' EXIT INT TERM

check() { # check <file> <asset name>
  [ "$verify" = 1 ] || return 0
  want=$(awk -v f="$2" '$2 == f || $2 == "*" f { print $1 }' "$tmp/SHA256SUMS")
  [ -n "$want" ] || die "$2 is not listed in SHA256SUMS"
  got=$(sha256 "$1")
  [ "$got" = "$want" ] || die "SHA-256 mismatch for $2 (expected $want, got $got)"
  say "  sha256 ok  $2"
}

say "aui: downloading $asset ($version) from $base"
fetch "$base/$asset" "$tmp/$asset" || die "download failed: $base/$asset"
if [ "$verify" = 1 ]; then fetch "$base/SHA256SUMS" "$tmp/SHA256SUMS" || die "download failed: $base/SHA256SUMS"; fi
check "$tmp/$asset" "$asset"

mkdir -p "$dir"
chmod 755 "$tmp/$asset"
mv -f "$tmp/$asset" "$dir/aui"
say "  installed  $dir/aui ($("$dir/aui" version 2>/dev/null || echo "version unknown"))"

if [ "$skill" = 1 ]; then
  fetch "$base/aui-skill.tar.gz" "$tmp/aui-skill.tar.gz" || die "download failed: $base/aui-skill.tar.gz"
  check "$tmp/aui-skill.tar.gz" aui-skill.tar.gz
  mkdir -p "$tmp/skill"
  tar -xzf "$tmp/aui-skill.tar.gz" -C "$tmp/skill"
  [ -f "$tmp/skill/aui/SKILL.md" ] || die "aui-skill.tar.gz has no aui/SKILL.md"
  if [ -z "$skill_dirs" ]; then
    # the usual agent skills dirs, only for agents that are installed (their config dir exists)
    for d in "$HOME/.claude" "$HOME/.codex" "$HOME/.agents"; do [ -d "$d" ] && skill_dirs="$skill_dirs
$d/skills"; done
    for p in "$HOME"/.config/claude-code/profiles/*/; do [ -d "$p" ] && skill_dirs="$skill_dirs
${p}skills"; done
    [ -n "$skill_dirs" ] || skill_dirs="
$HOME/.claude/skills"
  fi
  stamp=$(date +%Y%m%d-%H%M%S)
  printf '%s\n' "$skill_dirs" | while IFS= read -r sd; do
    [ -n "$sd" ] || continue
    sd=${sd%/}
    mkdir -p "$sd"
    dst=$sd/aui
    if [ -L "$dst" ]; then rm -f "$dst"                                    # a link (e.g. to a checkout): replace the link only
    elif [ -e "$dst" ]; then
      # keep the old copy outside the skills dir (a second folder with the same SKILL.md would load twice)
      bak=$HOME/.aui/skill-backup/$stamp/$(printf '%s' "$sd" | tr '/' '_')
      mkdir -p "$bak"; mv "$dst" "$bak/"; say "  kept old  $bak/aui"
    fi
    cp -R "$tmp/skill/aui" "$dst"
    say "  skill      $dst"
  done
fi

case ":$PATH:" in
  *":$dir:"*) ;;
  *) say ""; say "Note: $dir is not on your PATH. Add it, e.g.:"; say "  echo 'export PATH=\"$dir:\$PATH\"' >> ~/.profile" ;;
esac
say ""
say "Next: aui new hello && aui dev hello.tsx     (aui --help for everything)"
