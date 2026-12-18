#!/bin/bash
# Memory guard for T3. The T3 app starts this next to its server.
# Every few seconds it adds up the memory used by the server and everything it
# started (ffmpeg, whisper-cli, ...). Past the limit it stops all of them and
# says so, instead of letting the Mac run out of memory and freeze.
# It writes to a log that's kept between launches, so if something goes wrong
# we can see afterwards what was running.
#
#   guard.sh <server pid> <limit in MB> <log file>
set -u
server=$1
limit_mb=$2
log=$3
every=3          # seconds between checks
quiet_mb=2048    # under this, only write a line once a minute

# The server and everything below it.
tree() {
  echo "$1"
  local c
  for c in $(pgrep -P "$1"); do tree "$c"; done
}

# top's MEM counts compressed memory too; ps's RSS leaves it out, and that's
# where most of a runaway process ends up. Prints "<MB> <pid> <name>" per process.
measure() {
  local args=() p
  for p in "$@"; do args+=(-pid "$p"); done
  top -l 1 "${args[@]}" -stats pid,mem,command 2>/dev/null | awk '
    seen && $1 ~ /^[0-9]+$/ {
      m = $2; sub(/[+-]$/, "", m)
      u = substr(m, length(m)); n = substr(m, 1, length(m) - 1) + 0
      mb = (u == "G") ? n * 1024 : (u == "M") ? n : (u == "K") ? n / 1024 : (u == "T") ? n * 1048576 : n / 1048576
      name = $3; for (i = 4; i <= NF; i++) name = name " " $i
      printf "%d %s %s\n", mb, $1, name
    }
    $1 == "PID" { seen = 1 }'
}

stamp() { date '+%Y-%m-%d %H:%M:%S'; }

# Keep the log from growing without end.
if [ -f "$log" ] && [ "$(stat -f %z "$log")" -gt 5000000 ]; then mv -f "$log" "$log.old"; fi
echo "$(stamp) guard on: server $server, limit $limit_mb MB" >> "$log"

last=0
while kill -0 "$server" 2>/dev/null; do
  pids=$(tree "$server")
  rows=$(measure $pids)
  total=$(echo "$rows" | awk '{ s += $1 } END { print s + 0 }')
  now=$(date +%s)

  if [ "$total" -ge "$quiet_mb" ] || [ $((now - last)) -ge 60 ]; then
    echo "$(stamp) total ${total} MB | $(echo "$rows" | awk '{ printf "%s%s(%s) %d MB", sep, $3, $2, $1; sep = ", " }')" >> "$log"
    last=$now
  fi

  if [ "$total" -ge "$limit_mb" ]; then
    {
      echo "$(stamp) OVER LIMIT (${total} MB of ${limit_mb} MB). Stopping T3's server. What was running:"
      ps -o pid=,ppid=,rss=,etime=,command= -p "$(echo $pids | tr ' ' ',')" | cut -c1-400
    } >> "$log"
    # Helpers first, then the server itself.
    for p in $(echo "$pids" | tail -r); do kill -TERM "$p" 2>/dev/null; done
    sleep 3
    for p in $pids; do kill -KILL "$p" 2>/dev/null; done
    echo "$(stamp) stopped." >> "$log"
    /usr/bin/osascript -e "display alert \"T3 was using too much memory\" message \"T3's server reached $((total / 1024)) GB, so it was stopped before your Mac could freeze. Open T3 again to carry on. Details are in $log\" as critical" >/dev/null 2>&1 &
    exit 0
  fi
  sleep "$every"
done
echo "$(stamp) guard off: server stopped" >> "$log"
