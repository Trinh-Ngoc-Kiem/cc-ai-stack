# Deploy runbook: {{name}}

Generated for `infra.target: vps-compose`. The environments, secrets and approvals of this project are in `docs/infra.md`; the general parts of `docs/runbook.md` still apply.

One deploy path: `scripts/deploy.sh` runs **on the server**. GitHub Actions (`.github/workflows/deploy.yml`) calls it over ssh; by hand you run the same script. Requirements on the server: Ubuntu LTS, Docker >= 24 with the compose plugin, `curl`, `flock`, x86_64. Ports 80 and 443 (TCP, and 443 UDP) open in the host and cloud firewall; with a `DOMAIN`, the certificate cannot be issued otherwise.

## First time (once per server)

1. Create a deploy user, add it to the `docker` group (this is close to root: use a key only for this server) and add the ssh public key.
2. Create the directory (`DEPLOY_PATH`) and `.env` from `.env.prod.example`. Set `POSTGRES_PASSWORD`. Leave `DOMAIN` empty until DNS points at the server, then set it.
3. If the images are private: `docker login ghcr.io` on the server with a token that has `read:packages`.
4. On GitHub, per environment (`dev`, `prod`): secrets `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` (`ssh-keyscan -t ed25519 <host>`; add `-p <port>` when ssh is not on port 22), variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, optional `DEPLOY_PORT`. On `prod`, turn on **required reviewers**.

Each environment needs its own server: the proxy takes ports 80/443, so a server runs one stack. Docker Compose names the project, its containers and its database volume after the **last directory** of `DEPLOY_PATH`. Two apps or environments that ever share a server must differ there (`/srv/app-dev` and `/srv/app-prod`, not `/srv/dev/app` and `/srv/prod/app`), or they would share one database. Do not rename the directory later: the app would start on an empty database.

## Deploy

- Automatic: a push to `main` deploys `dev`; a `v*` tag deploys `prod` after approval.
- Manual run: Actions, `deploy`, "Run workflow", choose the environment.
- By hand on the server: `cd <DEPLOY_PATH> && IMAGE_PREFIX=ghcr.io/<owner>/<repo> bash scripts/deploy.sh <env> <image-tag>`.

The script locks against parallel runs, pulls the images, takes and checks a database dump (`backups/`), runs the migrations, starts the new containers, and checks `/api/health` through the proxy. If it fails before the migration, nothing changed. If it fails after, it tells you so.

## Check after deploying

- `docker compose -f docker-compose.prod.yml ps` shows every service healthy.
- `curl -fsS http(s)://<host>/api/health` returns `ok`; open the home page.
- `cat .deploy/current` is the tag you meant to deploy.
- Logs: `docker compose -f docker-compose.prod.yml logs --tail 100 api`.

## Roll back

`bash scripts/rollback.sh` returns to the image in `.deploy/previous`. **It never touches the database.** If the last migration is not compatible with the old image, restore the data too (next section) and decide with the team first.

## If a migration fails

The deploy stops before the new containers start, so the old release keeps running. Read the error in the deploy log.

- Prisma (NestJS): every later deploy is refused (error `P3009`) until the failure is resolved. Undo by hand anything the migration changed, then run this in the deploy directory on the server (`.deploy/env` names the running image):
  `(set -a; . .deploy/env; docker compose -f docker-compose.prod.yml run --rm migrate node_modules/.bin/prisma migrate resolve --rolled-back <migration-name>)`
  If the very first deploy failed here, `.deploy/env` does not exist yet: run `export IMAGE_PREFIX=ghcr.io/<owner>/<repo> IMAGE_TAG=<tag>` first and leave out `. .deploy/env;`.
- Alembic (FastAPI): the migration runs in a transaction and is undone. Fix it and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand.
- Flyway (Spring Boot): on PostgreSQL the migration runs in a transaction and is undone, and nothing is recorded, so no repair is needed. Fix the file and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand. Never edit a migration that was already applied (the checksum no longer matches and the next deploy is refused): add a new `V<n>__name.sql`.
{{#if goose}}- goose (Gin): on PostgreSQL each migration runs in a transaction and is undone, and nothing is recorded in `goose_db_version`, so no repair is needed. Fix the file and deploy again. A statement that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) needs `-- +goose NO TRANSACTION` and is the exception: check it by hand. goose does not compare the content of a migration that was already applied, so never edit one: add a new `<number>_name.sql` (the next number, five digits). Migrations only go forward; there is no `Down`.
{{/if}}
## Backup and restore

- Each deploy dumps the database to `backups/<timestamp>.dump` (the last `BACKUP_KEEP` are kept) and checks the dump can be read. Run `bash scripts/backup.sh` any time. Set `BACKUP_REMOTE` in `.env` to copy dumps off the server, and schedule `backup.sh` with cron.
- Restore **replaces the data**; do it only after confirming with the owner, ideally into a scratch database first:
  `docker compose -f docker-compose.prod.yml exec -T db pg_restore -U app -d app --clean --if-exists < backups/<file>.dump`
- Never run `docker compose down -v`, `docker volume rm` or `docker volume prune` on the server: they delete the database.
- Try a restore into a scratch database before you need it, and write the date in `docs/infra.md`.

## Variables and secrets (names only)

`POSTGRES_PASSWORD`, `DOMAIN`, `SENTRY_DSN`, `BACKUP_KEEP`, `BACKUP_REMOTE` in `.env` on the server; `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` as GitHub Environment secrets.

With Sentry, the browser DSN (`NEXT_PUBLIC_SENTRY_DSN` or `VITE_SENTRY_DSN`) is a GitHub **repository** variable: it is built into the web image.
