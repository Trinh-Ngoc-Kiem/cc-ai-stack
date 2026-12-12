#!/usr/bin/env bash
# Deploys one release to one environment: snapshot of the database, new task definitions, migrations, services, health check.
# Used by .github/workflows/deploy.yml; also usable by hand with credentials for the environment.
# Usage: bash scripts/aws-deploy.sh <environment> <image-tag>
# The images <ECR_PREFIX>-api:<tag> and <ECR_PREFIX>-web:<tag> must already be in ECR (the workflow pushes them).
# The database is never rolled back by a script: see docs/runbook-deploy.md.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=aws-lib.sh
. "$here/aws-lib.sh"

environment=${1:-}; tag=${2:-}
check_environment "$environment"; check_tag "$tag"
load_config
SNAPSHOT_KEEP=${SNAPSHOT_KEEP:-5}

say "checking the images of $tag"
require_images "$tag"

say "recording the release that runs now"
api_before=$(service_task_definition api); web_before=$(service_task_definition web)
api_tag_before=$(image_tag_of "$api_before"); web_tag_before=$(image_tag_of "$web_before")
echo "api: $api_tag_before, web: $web_tag_before"
rollback_hint="bash scripts/aws-rollback.sh $environment"
if [ "$api_tag_before" != bootstrap ] && [ "$api_tag_before" = "$web_tag_before" ]; then rollback_hint="$rollback_hint $api_tag_before"; fi

# 1. A snapshot of the database before anything changes. A failure here stops the deploy.
snapshot="$NAME_PREFIX-predeploy-$(echo "$tag" | tr -c 'a-zA-Z0-9\n-' '-')"
if aws rds describe-db-snapshots --db-snapshot-identifier "$snapshot" > /dev/null 2>&1; then snapshot="$snapshot-$(date +%H%M%S)"; fi
say "snapshot $snapshot"
aws rds create-db-snapshot --db-instance-identifier "$DB_INSTANCE_ID" --db-snapshot-identifier "$snapshot" > /dev/null \
  || die "could not start the snapshot; nothing changed"
aws rds wait db-snapshot-available --db-snapshot-identifier "$snapshot" \
  || die "the snapshot $snapshot did not become available; nothing changed"

# 2. New task definitions: the latest of each family with only the image replaced.
say "registering task definitions"
api_td=$(register_with_image "$NAME_PREFIX-api" api "$(image_uri api "$tag")") || die "could not register the api task definition; nothing changed"
web_td=$(register_with_image "$NAME_PREFIX-web" web "$(image_uri web "$tag")") || die "could not register the web task definition; nothing changed"
migrate_td=$(register_with_image "$NAME_PREFIX-migrate" migrate "$(image_uri api "$tag")") || die "could not register the migrate task definition; nothing changed"

# 3. Migrations, in a one-off task on the network of the api service. The services still run the old release.
say "running the migrations"
network=$(aws ecs describe-services --cluster "$ECS_CLUSTER" --services api --query 'services[0].networkConfiguration' --output json)
run=$(aws ecs run-task --cluster "$ECS_CLUSTER" --task-definition "$migrate_td" --launch-type FARGATE --count 1 --network-configuration "$network" --output json)
[ "$(echo "$run" | jq '.failures | length')" = 0 ] || die "could not start the migration task: $(echo "$run" | jq -c .failures); the services were not changed"
task=$(echo "$run" | jq -r '.tasks[0].taskArn')
task_id=${task##*/}
# The waiter gives up after about 10 minutes; a migration can take longer, and it must never run twice at once.
until aws ecs wait tasks-stopped --cluster "$ECS_CLUSTER" --tasks "$task"; do
  [ "$(aws ecs describe-tasks --cluster "$ECS_CLUSTER" --tasks "$task" --query 'tasks[0].lastStatus' --output text)" != STOPPED ] || break
  waited=$((${waited:-0} + 1))
  [ "$waited" -lt "${MIGRATION_MAX_WAITS:-6}" ] || die "the migration task $task is still running after $((waited * 10)) minutes. It was NOT stopped: do not deploy again until it ends (aws ecs describe-tasks --cluster $ECS_CLUSTER --tasks $task). The services were not changed."
  echo "the migration is still running; waiting"
done
exit_code=$(aws ecs describe-tasks --cluster "$ECS_CLUSTER" --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)
if [ "$exit_code" != 0 ]; then # a task that never ran its container has no exit code (None)
  aws logs get-log-events --log-group-name "/ecs/$NAME_PREFIX/migrate" --log-stream-name "migrate/migrate/$task_id" --limit 50 \
    --query 'events[].message' --output text 2>&1 | tail -n 50 || true
  cat >&2 <<MSG
error: the migration failed DURING the database migration (exit code $exit_code). The services were not changed: the old release still runs.
  Full log:  aws logs tail /ecs/$NAME_PREFIX/migrate --region $AWS_REGION
  Database:  the snapshot $snapshot was taken before the migration. See docs/runbook-deploy.md, "If a migration fails".
MSG
  exit 1
fi

# 4. The services: api first, then web.
say "updating the services"
update_service api "$api_td"
update_service web "$web_td"
if ! wait_for_services "$api_td" "$web_td"; then
  cat >&2 <<MSG
error: the services did not become stable on $tag (or the circuit breaker rolled them back).
  Events:    aws ecs describe-services --cluster $ECS_CLUSTER --services api web --query 'services[].events[:5]'
  Roll back: $rollback_hint
  The database was migrated: check docs/runbook-deploy.md before rolling back.
MSG
  exit 1
fi

say "health check $APP_URL"
if ! health_check; then
  echo "error: the health check of $APP_URL failed. Roll back with: $rollback_hint" >&2
  exit 1
fi

# 5. Only the newest predeploy snapshots are kept. Automated snapshots and the ones a person took are never touched.
say "cleaning old snapshots (keeping $SNAPSHOT_KEEP)"
old=$(aws rds describe-db-snapshots --db-instance-identifier "$DB_INSTANCE_ID" --snapshot-type manual \
  --query 'DBSnapshots[].[DBSnapshotIdentifier,SnapshotCreateTime]' --output json \
  | jq -r --arg prefix "$NAME_PREFIX-predeploy-" --argjson keep "$SNAPSHOT_KEEP" \
    'map(select(.[1] != null and (.[0] | startswith($prefix)))) | sort_by(.[1]) | reverse | .[$keep:][] | .[0]') || old=
for id in $old; do
  aws rds delete-db-snapshot --db-snapshot-identifier "$id" > /dev/null || echo "warning: could not delete the snapshot $id" >&2
done

say "deployed $tag to $environment"
