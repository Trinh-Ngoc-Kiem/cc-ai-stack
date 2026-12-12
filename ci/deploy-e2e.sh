#!/usr/bin/env bash
# A5b: deploys a freshly generated project to a fake VPS with the project's own scripts.
# Usage: ci/deploy-e2e.sh <generated-project-dir>
# Needs docker, ssh, curl and jq. The project must have its lockfile (pnpm install) so its Dockerfiles build.
# Every container and network it makes is named cc-e2e-* and removed on exit.
set -euo pipefail

project=${1:?usage: deploy-e2e.sh <generated-project-dir>}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d)
ssh_port=${E2E_SSH_PORT:-2222}
http_port=${E2E_HTTP_PORT:-8080}
registry_port=${E2E_REGISTRY_PORT:-5000}

say() { printf '\n==> %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then docker logs --tail 80 cc-e2e-vps 2>&1 || true; fi
  docker rm -f cc-e2e-vps cc-e2e-registry > /dev/null 2>&1 || true
  docker network rm cc-e2e-net > /dev/null 2>&1 || true
  docker volume rm cc-e2e-vps-docker > /dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT

say "registry and fake VPS"
ssh-keygen -q -t ed25519 -N '' -f "$work/key"
docker network create cc-e2e-net > /dev/null
docker run -d --name cc-e2e-registry --network cc-e2e-net --network-alias registry -p "127.0.0.1:$registry_port:5000" registry:2 > /dev/null
docker build -q -t cc-e2e-vps "$here/fake-vps" > /dev/null
docker run -d --name cc-e2e-vps --privileged --network cc-e2e-net -v cc-e2e-vps-docker:/var/lib/docker \
  -p "127.0.0.1:$ssh_port:22" -p "127.0.0.1:$http_port:80" -e AUTHORIZED_KEY="$(cat "$work/key.pub")" cc-e2e-vps > /dev/null

for _ in $(seq 1 60); do ssh-keyscan -p "$ssh_port" 127.0.0.1 2> /dev/null > "$work/known_hosts" && [ -s "$work/known_hosts" ] && break; sleep 1; done
[ -s "$work/known_hosts" ] || fail "sshd did not come up"
ssh_vps() { ssh -i "$work/key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$work/known_hosts" -p "$ssh_port" deploy@127.0.0.1 "$@"; }
for _ in $(seq 1 60); do ssh_vps 'docker info > /dev/null 2>&1' && break; sleep 1; done
ssh_vps 'docker info > /dev/null' || fail "the Docker daemon in the fake VPS did not start"

say "build and push two tags"
cd "$project"
for app in api web; do
  # The label makes t1 and t2 different images, so a rollback can be told apart from a no-op.
  for tag in t1 t2; do
    docker build -q --label "e2e.tag=$tag" -f "apps/$app/Dockerfile" -t "localhost:$registry_port/app-$app:$tag" . > /dev/null
  done
  docker push -q "localhost:$registry_port/app-$app:t1" > /dev/null
  docker push -q "localhost:$registry_port/app-$app:t2" > /dev/null
done

export DEPLOY_HOST=127.0.0.1 DEPLOY_PORT=$ssh_port DEPLOY_USER=deploy DEPLOY_PATH=/home/deploy/app
export IMAGE_PREFIX=registry:5000/app SSH_PRIVATE_KEY SSH_KNOWN_HOSTS
SSH_PRIVATE_KEY=$(cat "$work/key"); SSH_KNOWN_HOSTS=$(cat "$work/known_hosts")
deploy() { bash scripts/ci-deploy.sh dev "$1"; }
base="http://127.0.0.1:$http_port"
items() { curl --fail --silent "$base/api/items" | jq length; }

say "a wrong host key must stop the deploy"
ssh-keygen -q -t ed25519 -N '' -f "$work/other"
wrong_hosts="[127.0.0.1]:$ssh_port $(cut -d' ' -f1,2 "$work/other.pub")"
if SSH_KNOWN_HOSTS="$wrong_hosts" deploy t1 > "$work/badhost.log" 2>&1; then
  fail "deploy succeeded with a wrong host key"
fi
grep -qi 'host key verification failed' "$work/badhost.log" || { cat "$work/badhost.log"; fail "wrong host key was not what stopped the deploy"; }

say "the first deploy needs the .env the user creates by hand"
if deploy t1 > "$work/noenv.log" 2>&1; then fail "deploy succeeded without .env"; fi
grep -q "missing .env" "$work/noenv.log" || { cat "$work/noenv.log"; fail "missing .env was not what stopped the deploy"; }
# The error tells the user to copy the example, so the example must have been uploaded.
ssh_vps "test -f '$DEPLOY_PATH/.env.prod.example'" || fail ".env.prod.example was not copied to the server"
ssh_vps "printf 'POSTGRES_PASSWORD=e2e-secret\nDOMAIN=\nBACKUP_KEEP=2\n' > '$DEPLOY_PATH/.env'"

env_sum=$(ssh_vps "md5sum < '$DEPLOY_PATH/.env'")
running_tag() { ssh_vps "cd $DEPLOY_PATH && docker inspect --format '{{index .Config.Labels \"e2e.tag\"}}' \$(docker compose -f docker-compose.prod.yml ps -q api)"; }

# One value from the production database.
sql() { ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml exec -T db psql -U app -d app -tAc '$1'"; }
# The newest applied migration; the table differs per backend (Alembic, Flyway, goose or Prisma).
# Alembic, Flyway and goose run a migration in one transaction on PostgreSQL, so a failed one leaves nothing behind.
transactional=false
if [ -f apps/api/alembic.ini ]; then
  transactional=true
  applied_migration() { sql 'SELECT version_num FROM alembic_version'; }
elif [ -f apps/api/pom.xml ]; then
  transactional=true
  applied_migration() { sql 'SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1'; }
elif [ -f apps/api/go.mod ]; then
  transactional=true
  applied_migration() { sql 'SELECT version_id FROM goose_db_version WHERE is_applied ORDER BY id DESC LIMIT 1'; }
else
  applied_migration() { sql 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1'; }
fi
newest_dump() { ssh_vps "ls -1t $DEPLOY_PATH/backups/*.dump | head -n 1"; }

say "deploy t1: backup, migration, health through the proxy and the home page"
deploy t1
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
curl --fail --silent --output /dev/null "$base/"
curl --fail --silent -X POST -H 'content-type: application/json' -d '{"title":"e2e-keep-me"}' "$base/api/items" > /dev/null
before=$(items); [ "$before" -ge 1 ] || fail "seed record was not stored"
[ -n "$(newest_dump)" ] || fail "no backup was taken before the first migration"
migration=$(applied_migration); [ -n "$migration" ] || fail "no migration was applied"

say "deploy t1 again: idempotent, data kept"
deploy t1
[ "$(items)" = "$before" ] || fail "records changed after redeploying the same tag"

say "deploy t2"
deploy t2
[ "$(running_tag)" = t2 ] || fail "the running api image is not t2"
[ "$(items)" = "$before" ] || fail "records changed after deploying t2"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/previous")" = t1 ] || fail "previous is not t1"

say "rollback to t1"
ssh_vps "cd $DEPLOY_PATH && bash scripts/rollback.sh"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/current")" = t1 ] || fail "current is not t1 after rollback"
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1 after rollback"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
[ "$(items)" = "$before" ] || fail "records changed after rollback"

say "backups exist, are readable, and only BACKUP_KEEP are kept"
count=$(ssh_vps "ls $DEPLOY_PATH/backups/*.dump | wc -l")
[ "$count" = 2 ] || fail "expected 2 backups (3 deploys, BACKUP_KEEP=2), found $count"
ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml exec -T db pg_restore --list < \$(ls -1t backups/*.dump | head -n 1) > /dev/null"
[ "$(ssh_vps "md5sum < '$DEPLOY_PATH/.env'")" = "$env_sum" ] || fail ".env was changed by a deploy"

say "a migration that fails stops the deploy and leaves the old release running"
# t3 is t2 plus a migration that creates a table and then fails.
if [ -f apps/api/alembic.ini ]; then
  broken=apps/api/migrations/versions/9999_e2e_broken.py
  printf '%s\n' 'from alembic import op' 'revision = "9999"' "down_revision = \"$migration\"" 'def upgrade() -> None:' \
    '    op.execute("CREATE TABLE e2e_half_applied (id int)")' '    op.execute("SELECT * FROM e2e_no_such_table")' > "$broken"
elif [ -f apps/api/pom.xml ]; then
  broken=apps/api/src/main/resources/db/migration/V999__e2e_broken.sql
  printf '%s\n' 'CREATE TABLE e2e_half_applied (id int);' 'SELECT * FROM e2e_no_such_table;' > "$broken"
elif [ -f apps/api/go.mod ]; then
  broken=apps/api/migrations/00999_e2e_broken.sql
  printf '%s\n' '-- +goose Up' 'CREATE TABLE e2e_half_applied (id int);' 'SELECT * FROM e2e_no_such_table;' > "$broken"
else
  broken=apps/api/prisma/migrations/99999999999999_e2e_broken
  mkdir -p "$broken"
  printf '%s\n' 'CREATE TABLE e2e_half_applied (id int);' 'SELECT * FROM e2e_no_such_table;' > "$broken/migration.sql"
fi
docker build -q --label e2e.tag=t3 -f apps/api/Dockerfile -t "localhost:$registry_port/app-api:t3" . > /dev/null
rm -r "$broken"
docker tag "localhost:$registry_port/app-web:t2" "localhost:$registry_port/app-web:t3"
docker push -q "localhost:$registry_port/app-api:t3" > /dev/null
docker push -q "localhost:$registry_port/app-web:t3" > /dev/null

dump_before=$(newest_dump)
sleep 1 # dumps are named by the second
if deploy t3 > "$work/broken.log" 2>&1; then cat "$work/broken.log"; fail "deploy succeeded with a broken migration"; fi
grep -q "e2e_no_such_table" "$work/broken.log" || { cat "$work/broken.log"; fail "the broken migration was not what stopped the deploy"; }
grep -q "DURING the database migration" "$work/broken.log" || fail "the failure does not say the migration was what failed"
[ "$(newest_dump)" != "$dump_before" ] || fail "no backup was taken before the failing migration"
[ "$(running_tag)" = t1 ] || fail "the old release is no longer running"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/current")" = t1 ] || fail "current moved to the failed release"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
[ "$(items)" = "$before" ] || fail "records changed after a failed migration"
[ "$(applied_migration)" = "$migration" ] || fail "the failed migration was recorded as applied"

say "a rollback after the failed deploy is harmless"
ssh_vps "cd $DEPLOY_PATH && bash scripts/rollback.sh"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/previous")" = t1 ] || fail "previous is not t1 after the second rollback"
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1 after the second rollback"
[ "$(items)" = "$before" ] || fail "records changed after the second rollback"

# Alembic, Flyway and goose run in one transaction, so nothing is left behind. Prisma records the failure and refuses
# every later deploy until it is resolved with the command given in the runbook.
if [ "$transactional" = true ]; then
  # A count, so a failing ssh or psql (empty output) cannot pass.
  [ "$(sql "SELECT count(*) FROM information_schema.tables WHERE table_name = \$\$e2e_half_applied\$\$")" = 0 ] || fail "the failed migration left a table behind"
else
  say "Prisma: the next deploy is refused until the failed migration is resolved"
  if deploy t2 > "$work/blocked.log" 2>&1; then fail "deploy succeeded with an unresolved migration"; fi
  grep -q "P3009" "$work/blocked.log" || { cat "$work/blocked.log"; fail "the unresolved migration was not what stopped the deploy"; }
  # The command is taken from the generated runbook, so the document cannot drift from what works.
  # shellcheck disable=SC2016 # the backticks are the markdown around the command, not a substitution
  resolve=$(grep -o '`(set -a;[^`]*`' docs/runbook-deploy.md | tr -d '`' | sed 's/<[^>]*>/99999999999999_e2e_broken/')
  [ -n "$resolve" ] || fail "the runbook has no resolve command"
  ssh_vps "cd $DEPLOY_PATH && $resolve"
fi

say "the next good release deploys"
deploy t2
[ "$(running_tag)" = t2 ] || fail "the running api image is not t2 after the repair"
[ "$(items)" = "$before" ] || fail "records changed after deploying again"

say "A5b passed"
