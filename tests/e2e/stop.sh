#!/bin/bash
# 停掉 launch.sh 启动的应用
DATA="${STUDYWORD_USER_DATA:-/private/tmp/studyword-userdata}"
if [ -f "$DATA.pid" ]; then
  PID="$(cat "$DATA.pid")"
  kill "$PID" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$PID" 2>/dev/null || break; sleep 0.3; done
  kill -9 "$PID" 2>/dev/null || true
  rm -f "$DATA.pid"
  echo "stopped $PID"
else
  echo "no pid file"
fi
