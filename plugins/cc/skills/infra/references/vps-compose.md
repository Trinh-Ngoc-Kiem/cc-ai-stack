# Pipeline for `vps-compose`

`scaffold` generates the files (`docker-compose.prod.yml`, `Caddyfile`, `.env.prod.example`, `scripts/{deploy,backup,rollback,ci-deploy}.sh`, `.github/workflows/deploy.yml`) and `docs/runbook-deploy.md` with the commands and the one-time setup. `infra.md` records the project's own values and links to that runbook instead of copying it.

One deploy path: `scripts/deploy.sh <env> <image-tag>` runs **on the server**; GitHub Actions calls it over ssh, and `dev-deploy` uses the same command. The agent never holds a production key.

1. `push` to `main` deploys `dev`. `workflow_dispatch` or a `v*` tag deploys `prod`, which needs required reviewers on the GitHub Environment (the workflow cannot set this; it is in the checklist).
2. Build api and web images, tag with the short SHA, push to GHCR with `GITHUB_TOKEN`.
3. On the server: lock, record the running tag, pull, **back up the database and check the dump is readable**, run migrations (the one-off `migrate` service: `prisma migrate deploy` for NestJS, `alembic upgrade head` for FastAPI), `up -d --wait`, health check through the reverse proxy. A failure after migration prints rollback steps; the database is never rolled back automatically.
4. A migration that fails leaves the old containers running. Prisma then refuses later deploys until `prisma migrate resolve`; Alembic undoes the transaction. `docs/runbook-deploy.md` has the commands.
5. Rollback changes the image only. Restoring data is a separate runbook step that needs the user's confirmation.
6. Never `docker compose down -v`. The database port is never published; only the proxy listens on 80/443.

## First-time checklist to put in `docs/infra.md`

- VPS with Docker (Ubuntu LTS, Docker >= 24, x86_64), a deploy user and an ssh key.
- GitHub Environments `dev` and `prod`: secrets `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`; variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`; required reviewers on `prod`.
- `.env` on the server, created once by the user (`POSTGRES_PASSWORD`, `DOMAIN`, `SENTRY_DSN` if used).
- Private GHCR image: `docker login ghcr.io` on the server with a `read:packages` token.
- Point DNS at the server first, then set `DOMAIN` (empty means plain HTTP).
