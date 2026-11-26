#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
mkdir -p backend/build-test
javac --release 17 -encoding UTF-8 -cp backend/build -d backend/build-test backend/src/test/java/edu/os/scheduler/*.java
java -cp backend/build:backend/build-test edu.os.scheduler.SchedulerTest
