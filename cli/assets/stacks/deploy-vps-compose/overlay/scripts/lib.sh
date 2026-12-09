# shellcheck shell=bash
# Shared by the deploy scripts; sourced, not run. Works in the deploy directory on the server.
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
mkdir -p .deploy backups

die() { echo "error: $*" >&2; exit 1; }

[ -f .env ] || die "missing .env in $PWD; copy .env.prod.example and fill it in"

# Reads KEY from .env without sourcing it (values may contain shell characters).
env_get() { sed -n "s/^$1=//p" .env | tail -n 1; }

# Image prefix and tag of the running release; the caller may override them in the environment.
if [ -f .deploy/env ]; then
  [ -n "${IMAGE_PREFIX:-}" ] || IMAGE_PREFIX=$(sed -n 's/^IMAGE_PREFIX=//p' .deploy/env | tail -n 1)
  [ -n "${IMAGE_TAG:-}" ] || IMAGE_TAG=$(sed -n 's/^IMAGE_TAG=//p' .deploy/env | tail -n 1)
fi
export IMAGE_PREFIX="${IMAGE_PREFIX:-}" IMAGE_TAG="${IMAGE_TAG:-}"

compose() { docker compose -f docker-compose.prod.yml "$@"; }

# Checks the API through the reverse proxy, the way a visitor reaches it.
health_check() {
  local domain url
  local args=(--fail --silent --show-error --retry 30 --retry-all-errors --retry-delay 2)
  domain=$(env_get DOMAIN)
  if [ -n "$domain" ]; then
    # -k: the certificate may still be on its way on the first deploy.
    url="https://$domain/api/health"
    args+=(-k --resolve "$domain:443:127.0.0.1")
  else
    url="http://127.0.0.1/api/health"
  fi
  curl "${args[@]}" "$url" > /dev/null
}
