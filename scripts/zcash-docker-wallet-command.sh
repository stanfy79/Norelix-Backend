#!/usr/bin/env bash
set -euo pipefail

if ! command -v script >/dev/null 2>&1; then
    echo "ERROR: util-linux script is missing from the container image." >&2
    exit 127
fi
if (($# == 0)); then
    echo "ERROR: no zcash-devtool wallet command was provided." >&2
    exit 2
fi

printf -v wallet_command '%q ' "$@"
script -qec "$wallet_command" /dev/null
