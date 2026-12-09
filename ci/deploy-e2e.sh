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
ssh_vps "printf 'POSTGRES_PASSWORD=e2e-secret\nDOMAIN=\nBACKUP_KEEP=2\n' > '$DEPLOY_PATH/.env'"

env_sum=$(ssh_vps "md5sum < '$DEPLOY_PATH/.env'")
running_tag() { ssh_vps "cd $DEPLOY_PATH && docker inspect --format '{{index .Config.Labels \"e2e.tag\"}}' \$(docker compose -f docker-compose.prod.yml ps -q api)"; }

say "deploy t1: health through the proxy and the home page"
deploy t1
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
curl --fail --silent --output /dev/null "$base/"
curl --fail --silent -X POST -H 'content-type: application/json' -d '{"title":"e2e-keep-me"}' "$base/api/items" > /dev/null
before=$(items); [ "$before" -ge 1 ] || fail "seed record was not stored"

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

say "A5b passed"
