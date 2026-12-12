# Common problems with the tested stack

| Symptom | Cause and fix |
|---|---|
| `ERR_PNPM_IGNORED_BUILDS` | A dependency wants to run an install script. Find out what it does, then set it to `true` or `false` under `allowBuilds` in `pnpm-workspace.yaml` |
| Port already in use | Change the port and the matching URL in `.env` |
| `DATABASE_URL_TEST must point to a database whose name ends with "_test"` | A safety check; point it at `db-test`, never at the development database |
| `Cannot find module '../generated/prisma/client'` | Run `pnpm --filter api exec prisma generate` |
| CI fails on `--frozen-lockfile` | `pnpm-lock.yaml` was not committed |
| `uv` missing or too old (FastAPI) | `npx cc-ai-stack doctor` names the version; install or `uv self update` |
| Go missing or older than the pinned one (Gin) | `npx cc-ai-stack doctor` names it; install Go from https://go.dev/doc/install, then rerun. `go version` must work |
| `go mod tidy` fails while scaffolding (Gin) | It downloads modules: check the network and `GOPROXY`, then rerun `scaffold` in a clean directory |
| JDK missing, only a JRE, or older than 25 (Spring Boot) | `npx cc-ai-stack doctor` names it; install a Temurin JDK 25, then rerun. `javac -version` must work |
| `uv sync --locked` fails (FastAPI) | `apps/api/uv.lock` is missing or does not match `pyproject.toml`; run `uv lock` in `apps/api` and commit it |
| Docker build cannot find the lockfile | Run `pnpm install` before `docker compose build` |
| Nuxt container proxies `/api` to the wrong address | `API_URL` is fixed when the Nuxt image is built (build argument, default `http://api:3001`); rebuild after changing it |
| Generator refuses the Node version | Use Node 22.22.3+, 24.15+ or 26+ |
