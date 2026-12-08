# Common problems with the tested stack

| Symptom | Cause and fix |
|---|---|
| `ERR_PNPM_IGNORED_BUILDS` | A dependency wants to run an install script. Find out what it does, then set it to `true` or `false` under `allowBuilds` in `pnpm-workspace.yaml` |
| Port already in use | Change the port and the matching URL in `.env` |
| `DATABASE_URL_TEST must point to a database whose name ends with "_test"` | A safety check; point it at `db-test`, never at the development database |
| `Cannot find module '../generated/prisma/client'` | Run `pnpm --filter api exec prisma generate` |
| CI fails on `--frozen-lockfile` | `pnpm-lock.yaml` was not committed |
| Docker build cannot find the lockfile | Run `pnpm install` before `docker compose build` |
| Generator refuses the Node version | Use Node 22.22.3+, 24.15+ or 26+ |
