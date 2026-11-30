#!/bin/sh
# Keep `aui serve` running (restart if it exits). Start detached with:
#   setsid nohup contrib/aui-serve-loop.sh <dirs...> >/dev/null 2>&1 &
# Pass extra flags via AUI_SERVE_FLAGS (e.g. "--port 7790 --token").
AUI=${AUI:-aui}
mkdir -p "${AUI_HOME:-$HOME/.aui}/logs"
LOG="${AUI_HOME:-$HOME/.aui}/logs/serve.log"
while true; do
  echo "$(date -Is) starting aui serve $*" >>"$LOG"
  "$AUI" serve "$@" $AUI_SERVE_FLAGS >>"$LOG" 2>&1
  echo "$(date -Is) aui serve exited with $?; restarting in 3s" >>"$LOG"
  sleep 3
done
