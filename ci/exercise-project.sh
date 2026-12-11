#!/usr/bin/env bash
# Installs a generated project and runs everything it ships: checks, tests, build, containers and e2e.
# Usage: ci/exercise-project.sh <project dir>
set -euo pipefail
cd "$1"
cp .env.example .env
pnpm install --no-frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
if [ -f apps/web/nuxt.config.ts ]; then
  # The server build has to come back from the turbo cache, not only its log.
  rm -rf apps/web/.output
  pnpm turbo run build --filter=web | tee build2.log
  grep -q 'FULL TURBO' build2.log
  test -f apps/web/.output/server/index.mjs
  rm build2.log
fi
if [ -d apps/mobile ]; then
  # The second build has to come from the turbo cache. On GitHub Actions turbo groups the
  # logs without a task prefix, so only its summary line can be relied on.
  pnpm turbo run build --filter=mobile | tee build2.log
  grep -q 'FULL TURBO' build2.log
  rm build2.log
  pnpm --filter mobile run doctor
  docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:1.7.7 -color=false
fi
pnpm db:up
pnpm test:e2e
pnpm --filter web exec playwright install --with-deps chromium
pnpm e2e
docker compose up -d --build --wait
curl --fail --retry 20 --retry-all-errors --retry-delay 2 http://localhost:3000/api/health
E2E_BASE_URL=http://localhost:3000 pnpm e2e
