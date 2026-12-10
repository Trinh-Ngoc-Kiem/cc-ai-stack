#!/usr/bin/env bash
# Copies the deploy files to the server and runs scripts/deploy.sh there, over ssh with a checked host key.
# Used by .github/workflows/deploy.yml; also usable by hand from a machine that has the key.
# Usage: bash scripts/ci-deploy.sh <environment> <image-tag>
# Environment: DEPLOY_HOST DEPLOY_USER DEPLOY_PATH IMAGE_PREFIX SSH_PRIVATE_KEY SSH_KNOWN_HOSTS [DEPLOY_PORT]
# The remote commands expand variables on this side on purpose; every value is validated first.
# shellcheck disable=SC2029
set -euo pipefail

environment=${1:-}; tag=${2:-}
die() { echo "error: $*" >&2; exit 1; }
[[ $environment =~ ^[a-z][a-z0-9-]*$ ]] || die "invalid environment"
[[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]] || die "invalid image tag"
for name in DEPLOY_HOST DEPLOY_USER DEPLOY_PATH IMAGE_PREFIX SSH_PRIVATE_KEY SSH_KNOWN_HOSTS; do
  [ -n "${!name:-}" ] || die "$name is not set (see docs/infra.md, secrets and variables)"
done
[[ $DEPLOY_PATH =~ ^[A-Za-z0-9_./-]+$ ]] || die "DEPLOY_PATH may only contain letters, digits, _ . / -"
[[ $IMAGE_PREFIX =~ ^[a-z0-9._:/-]+$ ]] || die "IMAGE_PREFIX must be lower case, like ghcr.io/owner/repo"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
printf '%s\n' "$SSH_PRIVATE_KEY" > "$work/key"
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$work/known_hosts"

ssh_opts=(-i "$work/key" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes
  -o UserKnownHostsFile="$work/known_hosts" -p "${DEPLOY_PORT:-22}")
target="$DEPLOY_USER@$DEPLOY_HOST"

echo "==> copying deploy files to $DEPLOY_HOST:$DEPLOY_PATH"
ssh "${ssh_opts[@]}" "$target" "mkdir -p '$DEPLOY_PATH'"
tar -c docker-compose.prod.yml Caddyfile .env.prod.example scripts | ssh "${ssh_opts[@]}" "$target" "tar -x -C '$DEPLOY_PATH'"

echo "==> deploying $tag to $environment"
ssh "${ssh_opts[@]}" "$target" "cd '$DEPLOY_PATH' && IMAGE_PREFIX='$IMAGE_PREFIX' bash scripts/deploy.sh '$environment' '$tag'"
