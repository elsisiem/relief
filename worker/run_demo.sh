#!/usr/bin/env bash
# RELIEF demo: intake worksheet-1 -> Board plan -> worker runs every role until all plates await the teacher
# (or are described). Prints a live summary every 15 s. Afterwards approve / send back from the web app, or:
#   node worker/approve.mjs sendback <plateId> --note "..."   then   node worker/worker.mjs --ws <wsId> --until-settled
set -euo pipefail
cd "$(dirname "$0")/.."
WS_DIR="${1:-factory/samples/worksheet-1}"
[ -d worker/node_modules ] || (cd worker && npm i --silent)
echo "== intake $WS_DIR"
OUT=$(node worker/intake.mjs "$WS_DIR" --title "${TITLE:-Algebra & Biology worksheet 1}")
echo "$OUT"
WS=$(grep -oE '"wsId": "[^"]+"' <<<"$OUT" | cut -d'"' -f4)
echo "== worker (ws=$WS, concurrency 3, Ctrl-C stops after in-flight jobs)"
node worker/worker.mjs --ws "$WS" --until-settled --timeout "${TIMEOUT_MIN:-45}"
echo "== done. Trace pages: ${RELIEF_PUBLIC_URL:-https://relief-tawny.vercel.app}/trace/<plateId>  ws=$WS"
