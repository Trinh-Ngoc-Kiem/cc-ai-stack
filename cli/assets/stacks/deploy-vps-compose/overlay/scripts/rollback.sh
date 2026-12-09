#!/usr/bin/env bash
# Returns to the previous image. It never touches the database: restoring data is a separate, manual step (docs/runbook.md).
# Usage: bash scripts/rollback.sh
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[ -n "$IMAGE_PREFIX" ] || die "no image prefix recorded; has a deploy ever succeeded?"
previous=$(cat .deploy/previous 2>/dev/null || true)
[ -n "$previous" ] || die "no previous release recorded"
current=$(cat .deploy/current 2>/dev/null || true)

exec 9> .deploy/lock
flock -n 9 || die "a deploy is running"

echo "==> rolling back ${current:-?} -> $previous (database untouched)"
export IMAGE_TAG="$previous"
compose pull api web
compose up -d --wait --remove-orphans api web caddy
health_check

[ -z "$current" ] || echo "$current" > .deploy/previous
printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$IMAGE_PREFIX" "$previous" > .deploy/env
echo "$previous" > .deploy/current
echo "==> done: $previous"
