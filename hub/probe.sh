#!/bin/sh
# Prints one JSON object describing this machine. Runs on Linux and macOS with only sh + standard tools.
# Usage (on the hub):  ssh <host> 'sh -s' < probe.sh
os=$(uname -s)
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
# agent sessions = top-level claude / codex processes (by process name)
agents=$(pgrep -x 'claude|codex' 2>/dev/null | wc -l | tr -d ' ')
if [ "$os" = "Darwin" ]; then
  cores=$(sysctl -n hw.ncpu)
  load1=$(sysctl -n vm.loadavg | awk '{print $2}')
  memtotal=$(sysctl -n hw.memsize)
  pagesize=$(sysctl -n hw.pagesize)
  # available ≈ free + inactive + speculative + purgeable pages
  avail_pages=$(vm_stat | awk '/Pages free|Pages inactive|Pages speculative|Pages purgeable/ {gsub("\\.","",$NF); s+=$NF} END {print s+0}')
  memavail=$((avail_pages * pagesize))
  swapused=$(sysctl -n vm.swapusage | awk '{for(i=1;i<=NF;i++) if($i=="used") {v=$(i+2); sub("M","",v); print v*1048576}}')
  cpubusy=$(top -l 2 -n 0 -s 1 | awk '/CPU usage/ {u=$3; s=$5} END {gsub("%","",u); gsub("%","",s); print u+s}')
  osname="macOS $(sw_vers -productVersion)"
  temp=null
else
  cores=$(nproc)
  load1=$(cut -d' ' -f1 /proc/loadavg)
  memtotal=$(awk '/MemTotal/ {print $2*1024}' /proc/meminfo)
  memavail=$(awk '/MemAvailable/ {print $2*1024}' /proc/meminfo)
  swapused=$(awk '/SwapTotal/ {t=$2} /SwapFree/ {f=$2} END {print (t-f)*1024}' /proc/meminfo)
  cpubusy=$(awk '{u=$2+$4; t=$2+$4+$5} END {print 0}' /proc/stat >/dev/null; s1=$(head -1 /proc/stat); sleep 1; s2=$(head -1 /proc/stat); echo "$s1
$s2" | awk '{idle=$5+$6; tot=0; for(i=2;i<=NF;i++) tot+=$i; if (NR==1) {i1=idle; t1=tot} else {printf "%.1f", 100*(1-(idle-i1)/(tot-t1))}}')
  osname=$( (. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME") || uname -sr)
  t=$(cat /sys/class/thermal/thermal_zone*/temp /sys/class/hwmon/hwmon*/temp1_input 2>/dev/null | sort -n | tail -1)
  if [ -n "$t" ]; then temp=$(awk -v t="$t" 'BEGIN {printf "%.1f", t/1000}'); else temp=null; fi
fi
disk=$(df -k / | awk 'NR==2 {print $2*1024, $4*1024}')
disktotal=${disk% *}; diskfree=${disk#* }
gb() { awk -v b="$1" 'BEGIN {printf "%.1f", b/1073741824}'; }
printf '{"os":"%s","collected_at":"%s","cores":%s,"cpu_busy_percent":%s,"load_1m":%s,"mem_total_gb":%s,"mem_available_gb":%s,"swap_used_gb":%s,"disk_total_gb":%s,"disk_free_gb":%s,"temp_c":%s,"working_agents":%s}\n' \
  "$osname" "$now" "$cores" "${cpubusy:-0}" "$load1" "$(gb "$memtotal")" "$(gb "$memavail")" "$(gb "${swapused:-0}")" "$(gb "$disktotal")" "$(gb "$diskfree")" "$temp" "${agents:-0}"
