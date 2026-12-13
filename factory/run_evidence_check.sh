#!/usr/bin/env bash
# usage: see factory/run.mjs ; thin wrapper for lane ORCH
exec node "$(dirname "$0")/run.mjs" evidence "$@"
