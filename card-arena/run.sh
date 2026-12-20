#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out data
javac -encoding UTF-8 -d out src/main/java/id/cardarena/Main.java
java -cp out id.cardarena.Main "$@"
