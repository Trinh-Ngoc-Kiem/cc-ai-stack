#!/usr/bin/env bash
# Deploys an image tag. Runs on the server in the deploy directory; GitHub Actions and people use the same script.
# Usage: IMAGE_PREFIX=ghcr.io/owner/repo bash scripts/deploy.sh <environment> <image-tag>
# IMAGE_PREFIX is remembered after the first deploy.
# -E: the ERR trap must also fire for failures inside functions such as health_check.
set -Eeuo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

environment=${1:-}; tag=${2:-}
[ -n "$environment" ] && [ -n "$tag" ] || die "usage: deploy.sh <environment> <image-tag>"
[[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]] || die "invalid image tag '$tag'"
[ -n "$IMAGE_PREFIX" ] || die "IMAGE_PREFIX is not set (for example ghcr.io/owner/repo)"

exec 9> .deploy/lock
flock -n 9 || die "another deploy is running"

stage=before
on_error() {
  echo >&2
  if [ "$stage" = migrating ]; then
    echo "Deploy of $tag failed DURING the database migration. The previous release is still running." >&2
    echo "Read the error above, then \"If a migration fails\" in docs/runbook-deploy.md. A backup was taken just before (see backups/)." >&2
  elif [ "$stage" = migrated ]; then
    echo "Deploy of $tag failed AFTER the database migration." >&2
    echo "The database was not rolled back. To return to the previous image: bash scripts/rollback.sh" >&2
    echo "A backup was taken just before the migration (see backups/). Restoring it is a manual step: see docs/runbook-deploy.md." >&2
  else
    echo "Deploy of $tag failed BEFORE the database migration. Nothing was changed in the database." >&2
  fi
}
trap on_error ERR

current=$(cat .deploy/current 2>/dev/null || true)
# Remember what is running before touching anything, so rollback.sh also works after a deploy that fails halfway.
# Re-deploying the same tag keeps the older "previous".
if [ -n "$current" ] && [ "$current" != "$tag" ]; then echo "$current" > .deploy/previous; fi
export IMAGE_PREFIX IMAGE_TAG="$tag"

echo "==> $environment: $tag (running: ${current:-none})"
compose pull api web caddy db
compose up -d --wait db
bash scripts/backup.sh
stage=migrating
compose run --rm migrate
stage=migrated
compose up -d --wait --remove-orphans
health_check

# Only after everything passed.
printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\n' "$IMAGE_PREFIX" "$tag" > .deploy/env
echo "$tag" > .deploy/current
echo "==> done: $tag"
