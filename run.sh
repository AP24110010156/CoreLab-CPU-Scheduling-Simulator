#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -f backend/build/edu/os/scheduler/Main.class ]]; then ./build.sh; fi
java -cp backend/build edu.os.scheduler.Main "$@"
