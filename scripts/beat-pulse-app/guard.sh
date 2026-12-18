#!/bin/bash
# Memory guard for T3. The T3 app starts this next to its server.
# Every few seconds it looks at the server and everything it started (CSS
# workers, ffmpeg, whisper-cli, ...). If there are too many of them, or they
# use too much memory, it stops them all and says so, instead of letting the
# Mac run out of memory and freeze.
# It writes to a log that's kept between launches, so if something goes wrong
# we can see afterwards what was running.
#
#   guard.sh <server pid> <memory limit in MB> <log file> [project folder]
#
# Why the count limit: Next.js 16.2 could launch thousands of CSS workers
# (see vercel/next.js#92978). Each is small, so memory alone reacted too late.
set -u
server=$1
limit_mb=$2
log=$3
project=${4:-}
max_procs=150     # the server normally has well under 20
every=3           # seconds between checks
quiet_mb=2048     # under this, only write a line once a minute

stamp() { date '+%Y-%m-%d %H:%M:%S'; }

# Is the server still there? Asked twice, so one failed check can't end the watch.
alive() {
  kill -0 "$server" 2>/dev/null && return 0
  sleep 1
  ps -p "$server" >/dev/null 2>&1
}

# The server and everything below it, from one read of the process list,
# so it works the same with 5 processes or 5,000. Prints "pid rss_kb name".
tree() {
  ps -axo pid=,ppid=,rss=,comm= 2>/dev/null | awk -v root="$server" '
    { pid[NR] = $1; ppid[NR] = $2; rss[NR] = $3; name[NR] = $4; n = NR }
    END {
      keep[root] = 1
      do {
        added = 0
        for (i = 1; i <= n; i++) if (!(pid[i] in keep) && (ppid[i] in keep)) { keep[pid[i]] = 1; added = 1 }
      } while (added)
      for (i = 1; i <= n; i++) if (pid[i] in keep) { sub(/.*\//, "", name[i]); print pid[i], rss[i], name[i] }
    }'
}

# Memory per process from top, which also counts compressed memory (ps leaves
# that out). Only used while the list is short. Prints "MB pid name".
measure() {
  local args=() p
  for p in "$@"; do args+=(-pid "$p"); done
  top -l 1 "${args[@]}" -stats pid,mem,command 2>/dev/null | awk '
    seen && $1 ~ /^[0-9]+$/ {
      m = $2; sub(/[+-]$/, "", m)
      u = substr(m, length(m)); v = substr(m, 1, length(m) - 1) + 0
      mb = (u == "G") ? v * 1024 : (u == "M") ? v : (u == "K") ? v / 1024 : (u == "T") ? v * 1048576 : v / 1048576
      nm = $3; for (i = 4; i <= NF; i++) nm = nm " " $i
      printf "%d %s %s\n", mb, $1, nm
    }
    $1 == "PID" { seen = 1 }'
}

stop_all() {
  local reason=$1 pids=$2
  {
    echo "$(stamp) $reason. Stopping T3's server. What was running (first 40):"
    ps -o pid=,ppid=,rss=,etime=,command= -p "$(echo $pids | tr ' ' ',')" 2>/dev/null | head -40 | cut -c1-300
  } >> "$log"
  kill -STOP "$server" 2>/dev/null # so it can't start more while we clean up
  for p in $pids; do kill -KILL "$p" 2>/dev/null; done
  # Workers whose parent is already gone no longer show up in the tree.
  [ -n "$project" ] && pkill -KILL -f "$project/.next/" 2>/dev/null
  echo "$(stamp) stopped." >> "$log"
  /usr/bin/osascript -e "display alert \"T3 was stopped\" message \"$reason, so T3's server was stopped before your Mac could freeze. Open T3 again to carry on. Details are in $log\" as critical" >/dev/null 2>&1 &
  exit 0
}

# Keep the log from growing without end.
if [ -f "$log" ] && [ "$(stat -f %z "$log")" -gt 5000000 ]; then mv -f "$log" "$log.old"; fi
echo "$(stamp) guard on: server $server, limit $limit_mb MB / $max_procs processes" >> "$log"

last=0
while alive; do
  rows=$(tree)
  count=$(echo "$rows" | grep -c .)
  pids=$(echo "$rows" | awk '{ print $1 }')

  if [ "$count" -gt "$max_procs" ]; then
    stop_all "T3's server had $count processes running (normal is under 20)" "$pids"
  fi

  mem=$(measure $pids)
  total=$(echo "$mem" | awk '{ s += $1 } END { print s + 0 }')
  rss=$(echo "$rows" | awk '{ s += $2 } END { printf "%d", s / 1024 }')
  [ "$rss" -gt "$total" ] && total=$rss # whichever is higher, in case top came back empty

  now=$(date +%s)
  if [ "$total" -ge "$quiet_mb" ] || [ $((now - last)) -ge 60 ]; then
    echo "$(stamp) total ${total} MB, $count processes | $(echo "$mem" | sort -rn | head -8 | awk '{ printf "%s%s(%s) %d MB", sep, $3, $2, $1; sep = ", " }')" >> "$log"
    last=$now
  fi

  if [ "$total" -ge "$limit_mb" ]; then
    stop_all "T3 was using $(awk -v m="$total" 'BEGIN { printf "%.1f", m / 1024 }') GB of memory" "$pids"
  fi
  sleep "$every"
done
echo "$(stamp) guard off: server stopped" >> "$log"
