#!/usr/bin/env bash
# A5c: runs the deploy and rollback scripts of a generated AWS project against a fake aws CLI (ci/fake-aws).
# Usage: ci/aws-deploy-e2e.sh <generated-project-dir>
# Needs bash 4, jq, curl, python3 and git. No AWS account, no network beyond localhost.
set -euo pipefail

project=$(cd "${1:?usage: aws-deploy-e2e.sh <generated-project-dir>}" && pwd)
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d)
port=${E2E_HTTP_PORT:-8099}
server=
cleanup() { [ -z "$server" ] || kill "$server" 2> /dev/null || true; rm -rf "$work"; }
trap cleanup EXIT

say() { printf '\n==> %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

export FAKE_AWS_DIR=$work/aws
export PATH="$here/fake-aws:$PATH"
export AWS_REGION=us-east-1 ECS_CLUSTER=app-dev DB_INSTANCE_ID=app-dev NAME_PREFIX=app-dev DESIRED_COUNT=2
export ECR_PREFIX=123456789012.dkr.ecr.us-east-1.amazonaws.com/app-dev
export APP_URL=http://127.0.0.1:$port HEALTH_RETRY_DELAY=1 HEALTH_RETRIES=2
account=123456789012
deploy() { bash "$project/scripts/aws-deploy.sh" "$@"; }
rollback() { bash "$project/scripts/aws-rollback.sh" "$@"; }
calls() { cat "$FAKE_AWS_DIR/calls.log"; }
# The line number of the first call that matches, counted after line $2 (default 0); 0 when none.
line_of() { calls | awk -v re="$1" -v after="${2:-0}" 'NR > after && $0 ~ re { print NR; exit }' | { read -r n || true; echo "${n:-0}"; }; }
mark() { wc -l < "$FAKE_AWS_DIR/calls.log"; }
# td files are td/<family>/<revision>; an ARN ends with <family>:<revision>.
service_image() {
  local arn ref
  arn=$(jq -r .taskDefinition "$FAKE_AWS_DIR/svc/$1.json"); ref=${arn##*task-definition/}
  jq -r '.containerDefinitions[0].image' "$FAKE_AWS_DIR/td/${ref%%:*}/${ref##*:}"
}
snapshot_ids() { awk '{ print $1 }' "$FAKE_AWS_DIR/snapshots" | sort; }

# A project that was applied with Terraform and never deployed: zero tasks, the bootstrap image.
seed() {
  rm -rf "$FAKE_AWS_DIR"; mkdir -p "$FAKE_AWS_DIR/svc"
  : > "$FAKE_AWS_DIR/calls.log"; : > "$FAKE_AWS_DIR/snapshots"; echo 0 > "$FAKE_AWS_DIR/migrate_exit"
  printf '%s\n' app-dev-api:bootstrap app-dev-web:bootstrap app-dev-api:t1 app-dev-web:t1 app-dev-api:t2 app-dev-web:t2 app-dev-api:t3 app-dev-web:t3 > "$FAKE_AWS_DIR/images"
  local family container image
  for family in api web migrate; do
    container=$family; image=$family
    [ "$family" = migrate ] && image=api
    mkdir -p "$FAKE_AWS_DIR/td/app-dev-$family"
    jq -n --arg family "app-dev-$family" --arg name "$container" --arg image "$ECR_PREFIX-$image:bootstrap" --arg arn "arn:aws:ecs:us-east-1:$account:task-definition/app-dev-$family:1" \
      '{family: $family, taskDefinitionArn: $arn, revision: 1, status: "ACTIVE", cpu: "256", memory: "512", containerDefinitions: [{name: $name, image: $image, command: ["x"]}]}' \
      > "$FAKE_AWS_DIR/td/app-dev-$family/1"
  done
  for family in api web; do
    jq -n --arg td "arn:aws:ecs:us-east-1:$account:task-definition/app-dev-$family:1" \
      '{taskDefinition: $td, desiredCount: 0, networkConfiguration: {awsvpcConfiguration: {subnets: ["subnet-1"], securityGroups: ["sg-1"], assignPublicIp: "ENABLED"}}}' > "$FAKE_AWS_DIR/svc/$family.json"
  done
}

say "a health endpoint on localhost"
mkdir -p "$work/site/api"
echo '{"status":"ok"}' > "$work/site/api/health"; echo home > "$work/site/index.html"
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$work/site" > /dev/null 2>&1 &
server=$!
for _ in $(seq 1 30); do curl --silent --fail --output /dev/null "$APP_URL/api/health" && break; sleep 0.2; done

say "C-DEP-01 first deploy: snapshot, wait, register, migrate, api, web, stable, health"
seed
deploy dev t1 > "$work/out.log" 2>&1 || { cat "$work/out.log"; fail "the first deploy failed"; }
snapshot=$(line_of 'rds create-db-snapshot'); wait_snapshot=$(line_of 'rds wait db-snapshot-available'); register=$(line_of 'ecs register-task-definition')
run_task=$(line_of 'ecs run-task'); api=$(line_of 'ecs update-service .*--service api'); web=$(line_of 'ecs update-service .*--service web')
stable=$(line_of 'ecs wait services-stable' "$web")
[ "$snapshot" -gt 0 ] && [ "$snapshot" -lt "$wait_snapshot" ] && [ "$wait_snapshot" -lt "$register" ] && [ "$register" -lt "$run_task" ] \
  && [ "$run_task" -lt "$api" ] && [ "$api" -lt "$web" ] && [ "$web" -lt "$stable" ] || { calls; fail "the calls are out of order"; }
[ "$(calls | grep -c 'ecs register-task-definition')" = 3 ] || fail "expected 3 task definitions (api, web, migrate)"
[ "$(service_image api)" = "$ECR_PREFIX-api:t1" ] || fail "api does not run t1"
[ "$(service_image web)" = "$ECR_PREFIX-web:t1" ] || fail "web does not run t1"
[ "$(jq -r .desiredCount "$FAKE_AWS_DIR/svc/api.json")" = 2 ] || fail "the first deploy did not start DESIRED_COUNT tasks"
jq -e '.awsvpcConfiguration.subnets == ["subnet-1"]' "$FAKE_AWS_DIR/run-task.network" > /dev/null || fail "the migration did not use the network of the api service"
migrate_ref=$(sed 's/.*task-definition\///' "$FAKE_AWS_DIR/run-task.definition")
[ "$(jq -r '.containerDefinitions[0].image' "$FAKE_AWS_DIR/td/${migrate_ref%%:*}/${migrate_ref##*:}")" = "$ECR_PREFIX-api:t1" ] || fail "the migration does not run the api image of t1"
snapshot_ids | grep -qx 'app-dev-predeploy-t1' || fail "no predeploy snapshot of t1"

say "deploy t2, then C-DEP-05 rollback to the revision recorded before"
deploy dev t2 > "$work/out.log" 2>&1 || { cat "$work/out.log"; fail "deploy t2 failed"; }
grep -q 'api: t1, web: t1' "$work/out.log" || fail "the previous release was not recorded"
[ "$(service_image api)" = "$ECR_PREFIX-api:t2" ] || fail "api does not run t2"
start=$(mark)
rollback dev > "$work/out.log" 2>&1 || { cat "$work/out.log"; fail "the rollback failed"; }
[ "$(service_image api)" = "$ECR_PREFIX-api:t1" ] && [ "$(service_image web)" = "$ECR_PREFIX-web:t1" ] || fail "the rollback did not go back to t1"
! calls | tail -n +"$((start + 1))" | grep -qE 'rds |ecs run-task' || fail "the rollback touched the database or ran a migration"
rollback dev t2 > /dev/null 2>&1 || fail "rollback to a named tag failed"
[ "$(service_image api)" = "$ECR_PREFIX-api:t2" ] || fail "rollback to t2 did not apply"
rollback dev bootstrap > /dev/null 2>&1 && fail "rollback to the bootstrap placeholder was accepted"
rollback dev 'x;y' > /dev/null 2>&1 && fail "an invalid tag was accepted"
rollback dev t9 > /dev/null 2>&1 && fail "rollback to a tag that is not in ECR was accepted"

say "C-DEP-02 the migration exits with 1: the services are not changed"
seed; deploy dev t1 > /dev/null 2>&1; echo 1 > "$FAKE_AWS_DIR/migrate_exit"; start=$(mark)
if deploy dev t2 > "$work/out.log" 2>&1; then fail "the deploy succeeded with a failing migration"; fi
grep -q 'DURING the database migration' "$work/out.log" || fail "the failure does not say the migration failed"
grep -q 'already exists' "$work/out.log" || fail "the migration log was not printed"
! calls | tail -n +"$((start + 1))" | grep -q 'ecs update-service' || fail "update-service was called after a failed migration"
[ "$(service_image api)" = "$ECR_PREFIX-api:t1" ] || fail "the old release is no longer running"

say "a task definition cannot be registered: nothing changes, not even the services (one of three failing in the middle)"
for family in app-dev-web app-dev-migrate; do
  seed
  if FAKE_AWS_REGISTER_FAIL_FAMILY=$family deploy dev t1 > "$work/out.log" 2>&1; then fail "the deploy succeeded when $family could not be registered"; fi
  grep -q 'could not register' "$work/out.log" || { cat "$work/out.log"; fail "$family: the failure is not reported"; }
  ! calls | grep -qE 'ecs run-task|ecs update-service' || fail "$family: the deploy went on"
done

say "a migration that outlives the waiter is not reported as failed and is never started twice"
seed
if FAKE_AWS_TASK_RUNNING=1 MIGRATION_MAX_WAITS=2 deploy dev t1 > "$work/out.log" 2>&1; then fail "the deploy succeeded while the migration still ran"; fi
grep -q 'still running' "$work/out.log" || { cat "$work/out.log"; fail "a running migration is not reported as such"; }
! grep -q 'DURING the database migration' "$work/out.log" || fail "a running migration was reported as failed"
[ "$(calls | grep -c 'ecs run-task')" = 1 ] || fail "the migration was started more than once"
! calls | grep -q 'ecs update-service' || fail "the services changed while the migration ran"

say "the migration task cannot start"
seed; start=$(mark)
if FAKE_AWS_RUNTASK_FAIL=1 deploy dev t1 > "$work/out.log" 2>&1; then fail "the deploy succeeded without a migration task"; fi
grep -q 'could not start the migration task' "$work/out.log" || fail "the failure is not reported"
! calls | grep -q 'ecs update-service' || fail "update-service was called"

say "C-DEP-03 the snapshot fails or never becomes available: stop before the migration"
for injected in FAKE_AWS_SNAPSHOT_FAIL FAKE_AWS_SNAPSHOT_WAIT_FAIL; do
  seed
  if env "$injected=1" bash "$project/scripts/aws-deploy.sh" dev t1 > "$work/out.log" 2>&1; then fail "the deploy succeeded with $injected"; fi
  ! calls | grep -qE 'ecs register-task-definition|ecs run-task|ecs update-service' || fail "$injected: the deploy went on after the snapshot"
  grep -q 'nothing changed' "$work/out.log" || fail "$injected: the failure is not explained"
done

say "an image that is not in ECR stops the deploy before the snapshot"
seed
if deploy dev t7 > "$work/out.log" 2>&1; then fail "the deploy succeeded without the image"; fi
! calls | grep -q 'rds ' || fail "a snapshot was taken for an image that does not exist"

say "C-DEP-04 the services never become stable, the circuit breaker rolls back, or the health check fails: exit 1 and the rollback command"
seed; deploy dev t1 > /dev/null 2>&1
if FAKE_AWS_STABLE_FAIL=1 deploy dev t2 > "$work/out.log" 2>&1; then fail "the deploy succeeded when the services never became stable"; fi
grep -q 'bash scripts/aws-rollback.sh dev t1' "$work/out.log" || { cat "$work/out.log"; fail "the rollback command is not printed (stable)"; }
seed; deploy dev t1 > /dev/null 2>&1
if FAKE_AWS_BREAKER=1 deploy dev t2 > "$work/out.log" 2>&1; then fail "the deploy succeeded after a circuit-breaker rollback"; fi
grep -q 'bash scripts/aws-rollback.sh dev t1' "$work/out.log" || fail "the rollback command is not printed (breaker)"
seed
if APP_URL=http://127.0.0.1:1 deploy dev t1 > "$work/out.log" 2>&1; then fail "the deploy succeeded with a failing health check"; fi
grep -q 'error: the health check' "$work/out.log" || fail "the health check failure is not reported"
# A first release has nothing to go back to: the hint must not name the bootstrap placeholder.
! grep -q 'aws-rollback.sh dev bootstrap' "$work/out.log" || fail "the rollback hint names bootstrap"

say "C-DEP-07 old predeploy snapshots are removed, automatic and manual ones are not"
seed
{ for n in 1 2 3 4 5 6 7; do echo "app-dev-predeploy-old$n 2026-01-0$n manual"; done
  echo "rds:app-dev-2026-01-01 2025-01-01 automated"; echo "my-own-backup 2024-01-01 manual"; } > "$FAKE_AWS_DIR/snapshots"
deploy dev t1 > "$work/out.log" 2>&1 || { cat "$work/out.log"; fail "deploy failed"; }
[ "$(snapshot_ids | grep -c 'predeploy')" = 5 ] || { snapshot_ids; fail "expected 5 predeploy snapshots"; }
snapshot_ids | grep -qx 'app-dev-predeploy-t1' || fail "the new snapshot was deleted"
snapshot_ids | grep -qx 'my-own-backup' || fail "a snapshot that is not a predeploy one was deleted"
snapshot_ids | grep -qx 'rds:app-dev-2026-01-01' || fail "an automated snapshot was deleted"
! snapshot_ids | grep -qx 'app-dev-predeploy-old1' || fail "the oldest predeploy snapshot was kept"

say "a redeploy of the same tag does not reuse the snapshot name"
deploy dev t1 > /dev/null 2>&1 || fail "redeploy failed"
[ "$(snapshot_ids | grep -c 'app-dev-predeploy-t1')" = 2 ] || fail "the second snapshot of t1 was not named apart"

say "C-DEP-06 an environment the project does not declare is skipped"
git -C "$work" init -q plan-repo && git -C "$work/plan-repo" -c user.name=e2e -c user.email=e2e@example.invalid commit -q --allow-empty -m init
# The step of the workflow itself: from "declared=" to the last write of GITHUB_OUTPUT.
awk '/declared=/ { on = 1 } on { print } on && /GITHUB_OUTPUT/ { exit }' "$project/.github/workflows/deploy.yml" | sed 's/^          //' > "$work/plan.sh"
grep -q 'GITHUB_OUTPUT' "$work/plan.sh" || fail "could not find the plan step in deploy.yml"
plan() { # <event> <ref> <input> -> the environment output
  (cd "$work/plan-repo" && : > "$work/output" && GITHUB_EVENT_NAME=$1 GITHUB_REF=$2 INPUT_ENVIRONMENT=${3:-} GITHUB_OUTPUT=$work/output bash -c "set -euo pipefail; $(cat "$work/plan.sh")" > /dev/null \
    && sed -n 's/^environment=//p' "$work/output")
}
[ "$(plan push refs/heads/main)" = dev ] || fail "a push to main does not deploy dev"
if [ -d "$project/infra/terraform/envs/prod" ]; then
  [ "$(plan push refs/tags/v1.0.0)" = prod ] || fail "a v tag does not deploy prod"
else
  [ -z "$(plan push refs/tags/v1.0.0)" ] || fail "a v tag deployed an environment the project does not declare"
fi
[ -z "$(plan workflow_dispatch refs/heads/main nonexistent)" ] || fail "an undeclared environment was deployed"

say "A5c passed"
