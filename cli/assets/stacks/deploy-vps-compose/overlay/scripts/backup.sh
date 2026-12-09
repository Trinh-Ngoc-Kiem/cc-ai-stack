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
