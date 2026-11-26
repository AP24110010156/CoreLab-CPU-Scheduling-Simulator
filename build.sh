#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backend/build
javac --release 17 -encoding UTF-8 -d backend/build backend/src/main/java/edu/os/scheduler/*.java
echo "Java build complete."
