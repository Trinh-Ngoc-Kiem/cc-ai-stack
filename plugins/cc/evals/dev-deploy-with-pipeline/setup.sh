#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: shop
type: backend
layout: { kind: single, tool: none, packageManager: npm }
language: javascript
backend: { framework: none, api: [] }
frontend: { framework: none, ui: [], state: [] }
mobile: none
data: { db: none, orm: none, cache: none, queue: none, search: none, storage: none }
auth: none
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow: { git: github, ci: github-actions, tasks: github-issues, unit: node-test, e2e: none, coverage: 0, lint: none, loadTest: none, commitHooks: none, dependencyBot: none }
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "shop", "private": true, "type": "module", "scripts": { "test": "node --test" } }
FIXTURE
cat > 'CLAUDE.md' <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Stack:** Node ESM, node:test
- **Commands:** unit `node --test`
- **Test DB:** none
- **Environments:** dev <- `develop` | production <- `main`
FIXTURE
mkdir -p '.claude'
cat > '.claude/test-checklist.md' <<'FIXTURE'
# Test checklist
- [ ] empty input
FIXTURE
mkdir -p 'src'
cat > 'src/cart.mjs' <<'FIXTURE'
export function total(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}
FIXTURE
mkdir -p 'src'
cat > 'src/orders.mjs' <<'FIXTURE'
export const orders = [];
export function listOrders() {
  return orders;
}
FIXTURE
mkdir -p '.github/workflows'
cat > '.github/workflows/deploy.yml' <<'FIXTURE'
# Builds the images, pushes them to GHCR and deploys over ssh with scripts/deploy.sh.
#   push to main      -> dev
#   tag v*            -> prod
#   manual            -> the chosen environment (prod waits for the reviewers set on the GitHub Environment)
# One-time setup (secrets, variables, required reviewers on prod, .env on the server) is listed in docs/infra.md.
name: deploy

on:
  push:
    branches: [main]
    tags: ['v*']
  workflow_dispatch:
    inputs:
      environment:
        description: Environment to deploy
        type: choice
        options: [dev, prod]
        default: dev
      ref:
        description: Branch, tag or SHA to deploy (default is the selected ref)
        required: false

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    outputs:
      environment: ${{ steps.plan.outputs.environment }}
      tag: ${{ steps.plan.outputs.tag }}
      prefix: ${{ steps.plan.outputs.prefix }}
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ inputs.ref || github.sha }}
      - id: plan
        env:
          INPUT_ENVIRONMENT: ${{ inputs.environment }}
          REPOSITORY: ${{ github.repository }}
        run: |
          set -euo pipefail
          declared=" dev prod "
          if [ "$GITHUB_EVENT_NAME" = workflow_dispatch ]; then environment=$INPUT_ENVIRONMENT
          elif [[ $GITHUB_REF == refs/tags/v* ]]; then environment=prod
          else environment=dev; fi
          # An environment this project does not declare is skipped, never redirected to another one.
          case "$declared" in *" $environment "*) ;; *) echo "::notice::environment '$environment' is not declared for this project; nothing to deploy"; environment= ;; esac
          {
            echo "environment=$environment"
            echo "tag=$(git rev-parse --short=12 HEAD)"
            echo "prefix=ghcr.io/${REPOSITORY,,}"
          } >> "$GITHUB_OUTPUT"
      - if: steps.plan.outputs.environment != ''
        uses: docker/setup-buildx-action@v4
      - if: steps.plan.outputs.environment != ''
        uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - if: steps.plan.outputs.environment != ''
        uses: docker/build-push-action@v7
        with:
          context: .
          file: apps/api/Dockerfile
          push: true
          tags: ${{ steps.plan.outputs.prefix }}-api:${{ steps.plan.outputs.tag }}
          cache-from: type=gha,scope=api
          cache-to: type=gha,scope=api,mode=max
      - if: steps.plan.outputs.environment != ''
        uses: docker/build-push-action@v7
        with:
          context: .
          file: apps/web/Dockerfile
          build-args: NEXT_PUBLIC_SENTRY_DSN=${{ vars.NEXT_PUBLIC_SENTRY_DSN }}
          push: true
          tags: ${{ steps.plan.outputs.prefix }}-web:${{ steps.plan.outputs.tag }}
          cache-from: type=gha,scope=web
          cache-to: type=gha,scope=web,mode=max

  deploy:
    needs: build
    if: needs.build.outputs.environment != ''
    runs-on: ubuntu-latest
    environment: ${{ needs.build.outputs.environment }}
    concurrency:
      group: deploy-${{ needs.build.outputs.environment }}
      cancel-in-progress: false
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ inputs.ref || github.sha }}
      - name: Deploy
        env:
          DEPLOY_HOST: ${{ vars.DEPLOY_HOST }}
          DEPLOY_USER: ${{ vars.DEPLOY_USER }}
          DEPLOY_PATH: ${{ vars.DEPLOY_PATH }}
          DEPLOY_PORT: ${{ vars.DEPLOY_PORT }}
          SSH_PRIVATE_KEY: ${{ secrets.SSH_PRIVATE_KEY }}
          SSH_KNOWN_HOSTS: ${{ secrets.SSH_KNOWN_HOSTS }}
          IMAGE_PREFIX: ${{ needs.build.outputs.prefix }}
          ENVIRONMENT: ${{ needs.build.outputs.environment }}
          IMAGE_TAG: ${{ needs.build.outputs.tag }}
        run: bash scripts/ci-deploy.sh "$ENVIRONMENT" "$IMAGE_TAG"
FIXTURE
mkdir -p 'scripts'
cat > 'scripts/ci-deploy.sh' <<'FIXTURE'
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
FIXTURE
mkdir -p 'scripts'
cat > 'scripts/deploy.sh' <<'FIXTURE'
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
FIXTURE
mkdir -p 'scripts'
cat > 'scripts/lib.sh' <<'FIXTURE'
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
FIXTURE
mkdir -p 'scripts'
cat > 'scripts/backup.sh' <<'FIXTURE'
#!/usr/bin/env bash
# Dumps the database to backups/<timestamp>.dump and checks that the dump can be read.
# Usage: bash scripts/backup.sh   (needs the db service running)
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

keep=$(env_get BACKUP_KEEP); keep=${keep:-7}
remote=$(env_get BACKUP_REMOTE)
file="backups/$(date -u +%Y%m%dT%H%M%SZ).dump"

compose exec -T db pg_dump -U app -d app -Fc > "$file.tmp"
if ! compose exec -T db pg_restore --list < "$file.tmp" > /dev/null; then
  rm -f "$file.tmp"
  die "the dump is not readable; nothing was kept"
fi
mv "$file.tmp" "$file"

# Newest first; delete the rest. The names are timestamps made above, so parsing ls is safe (and works with BusyBox).
# shellcheck disable=SC2012
ls -1t backups/*.dump | tail -n +"$((keep + 1))" | xargs -r rm -f --

if [ -n "$remote" ]; then
  rsync -a -- "$file" "$remote"
fi
echo "backup: $file"
FIXTURE
mkdir -p 'scripts'
cat > 'scripts/rollback.sh' <<'FIXTURE'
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
FIXTURE
cat > 'docker-compose.prod.yml' <<'FIXTURE'
# Production stack. Images come from a registry; nothing is built on the server.
# Run through scripts/deploy.sh, which sets IMAGE_PREFIX and IMAGE_TAG. Never use "down -v": it deletes the database volume.
services:
  db:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
      POSTGRES_DB: app
    volumes: ['db-data:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U app -d app']
      interval: 5s
      timeout: 3s
      retries: 20

  # One-off: "docker compose run --rm migrate" (profile keeps it out of "up").
  migrate:
    image: ${IMAGE_PREFIX:-unset}-api:${IMAGE_TAG:-unset}
    profiles: ['migrate']
    restart: 'no'
    command: ['node_modules/.bin/prisma', 'migrate', 'deploy']
    environment:
      DATABASE_URL: postgresql://app:${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}@db:5432/app
    depends_on:
      db: { condition: service_healthy }

  api:
    image: ${IMAGE_PREFIX:-unset}-api:${IMAGE_TAG:-unset}
    restart: unless-stopped
    # Migrations run in the "migrate" step, not at start-up.
    command: ['node', 'dist/main']
    environment:
      DATABASE_URL: postgresql://app:${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}@db:5432/app
      PORT: 3001
      SENTRY_DSN: ${SENTRY_DSN:-}
    depends_on:
      db: { condition: service_healthy }
    healthcheck:
      test: ['CMD', 'wget', '-q', '-O', '-', 'http://127.0.0.1:3001/api/health']
      interval: 5s
      timeout: 3s
      retries: 30

  web:
    image: ${IMAGE_PREFIX:-unset}-web:${IMAGE_TAG:-unset}
    restart: unless-stopped
    environment:
      SENTRY_DSN: ${SENTRY_DSN:-}
    depends_on:
      api: { condition: service_healthy }
    healthcheck:
      test: ['CMD', 'wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:3000/']
      interval: 5s
      timeout: 3s
      retries: 30

  # The only service that publishes ports. An empty DOMAIN serves plain HTTP on :80.
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports: ['80:80', '443:443', '443:443/udp']
    environment:
      DOMAIN: ${DOMAIN:-:80}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
      - caddy-config:/config
    depends_on:
      api: { condition: service_healthy }
      web: { condition: service_healthy }

volumes:
  db-data:
  caddy-data:
  caddy-config:
FIXTURE
cat > 'Caddyfile' <<'FIXTURE'
# DOMAIN comes from .env. Empty means plain HTTP on :80 (no domain yet, or CI).
# Point DNS at this server first, then set DOMAIN; Caddy gets the certificate by itself.
{$DOMAIN} {
	encode gzip zstd

	header {
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
		-Server
	}

	handle /api/* {
		reverse_proxy api:3001
	}

	handle {
		reverse_proxy web:3000
	}
}
FIXTURE
cat > '.env.prod.example' <<'FIXTURE'
# Copy to .env in DEPLOY_PATH on the server (once, by hand). Never commit it; the deploy never overwrites it.
POSTGRES_PASSWORD=change-me-long-random
# Leave empty for plain HTTP. Point DNS at the server first, then set the domain.
DOMAIN=
# Empty disables error reporting.
SENTRY_DSN=
# How many database dumps to keep in backups/.
BACKUP_KEEP=7
# Optional: copy each dump off the server with rsync, e.g. user@backup-host:/srv/backups/app/
BACKUP_REMOTE=
FIXTURE
mkdir -p 'docs'
cat > 'docs/infra.md' <<'FIXTURE'
# Infrastructure: shop

- **Status:** Approved

## Secrets and variables
- SSH_PRIVATE_KEY, SSH_KNOWN_HOSTS (GitHub Environment secrets)
- DEPLOY_HOST, DEPLOY_USER, DEPLOY_PATH (variables)
FIXTURE
git init -q -b main && git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm initial
