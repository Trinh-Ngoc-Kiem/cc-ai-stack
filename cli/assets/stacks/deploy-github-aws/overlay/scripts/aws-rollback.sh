#!/usr/bin/env bash
# Puts the api and web services back on an earlier image. It never touches the database.
# Usage: bash scripts/aws-rollback.sh <environment> [image-tag]
# Run it twice and the second run goes back one more release than you may expect: after a rollback the newest revision IS the old image,
# so pass the tag when in doubt.
# Without a tag, the newest earlier image of the api service is used (the task definitions of the last 10 revisions are read).
# The services keep their other settings: only the image changes.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=aws-lib.sh
. "$here/aws-lib.sh"

environment=${1:-}; target=${2:-}
check_environment "$environment"
load_config

api_now=$(service_task_definition api)
current=$(image_tag_of "$api_now")

if [ -z "$target" ]; then
  family=${api_now%:*}; revision=${api_now##*:}
  for ((back = 1; back <= 10 && revision - back > 0; back++)); do
    candidate=$(image_tag_of "$family:$((revision - back))" 2> /dev/null) || continue
    if [ -n "$candidate" ] && [ "$candidate" != "$current" ] && [ "$candidate" != bootstrap ]; then target=$candidate; break; fi
  done
  [ -n "$target" ] || die "found no earlier image in the last 10 revisions; pass the tag: bash scripts/aws-rollback.sh $environment <image-tag>"
fi
check_tag "$target"
[ "$target" != bootstrap ] || die "bootstrap is the placeholder image Terraform creates, not a release"

say "rolling $environment back from $current to $target"
require_images "$target"
api_td=$(register_with_image "$(service_task_definition api)" api "$(image_uri api "$target")") || die "could not register the api task definition; nothing changed"
web_td=$(register_with_image "$(service_task_definition web)" web "$(image_uri web "$target")") || die "could not register the web task definition; the api was not changed"
update_service api "$api_td"
update_service web "$web_td"
wait_for_services "$api_td" "$web_td" || die "the services did not become stable on $target"
health_check || die "the health check of $APP_URL failed after the rollback"
echo "rolled back to $target. The database was not changed: if the last migration is not compatible with this image, see docs/runbook-deploy.md."
