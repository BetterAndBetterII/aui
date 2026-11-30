#!/bin/sh
# Hub-side collector: probe each machine over ssh and push the result to an aui server.
#   AUI_URL=http://<aui-host>:7790 AUI_TOKEN=... ./collect-machines.sh hosts.txt
# hosts.txt: one machine per line:  <id> <ssh-target> <display name...>     ("local" as ssh-target = this machine)
# Run every minute from cron/systemd:  * * * * * /path/collect-machines.sh /path/hosts.txt
set -u
here=$(cd "$(dirname "$0")" && pwd)
hosts=${1:-$here/hosts.txt}
url=${AUI_URL:?set AUI_URL to the aui server base URL}
items=""
while read -r id target name; do
  case "$id" in ""|\#*) continue ;; esac
  if [ "$target" = "local" ]; then out=$(sh "$here/probe.sh" 2>/dev/null)
  else out=$(timeout 25 ssh -o BatchMode=yes -o ConnectTimeout=8 "$target" 'sh -s' < "$here/probe.sh" 2>/dev/null); fi
  if [ -n "$out" ]; then
    item=$(printf '%s' "$out" | sed "s/^{/{\"id\":\"$id\",\"name\":\"$name\",\"ok\":true,/")
  else
    item="{\"id\":\"$id\",\"name\":\"$name\",\"ok\":false,\"error\":\"unreachable over ssh\",\"collected_at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}"
  fi
  items="${items:+$items,}$item"
done < "$hosts"
body="{\"source\":\"$(hostname)\",\"items\":[$items]}"
auth=""; [ -n "${AUI_TOKEN:-}" ] && auth="Authorization: Bearer $AUI_TOKEN"
curl -sS -m 20 -X POST "$url/api/ingest/machines" -H 'content-type: application/json' ${auth:+-H "$auth"} --data-binary "$body"
echo
