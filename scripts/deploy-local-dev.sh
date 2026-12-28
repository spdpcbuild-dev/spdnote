#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
sha="${1:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$(git rev-parse HEAD)" == "$sha" ]] || { echo 'Expected exact verified commit SHA' >&2; exit 1; }
[[ -z "$(git status --porcelain --untracked-files=normal)" ]] || { echo 'Use a clean checkout' >&2; exit 1; }
python3 scripts/deploy_local_dev.py "$sha" "${2:-}" "${3:-}"
