# Changelog

## [Unreleased]

## 0.13.0

### Added
- CLI: Go with Gin is a tested backend (T1). `language: go` with `backend.framework: gin` generates `apps/api` with GORM (pgx) and goose migrations embedded in the binary, `go test` with a coverage threshold from the manifest, gofmt + `go vet` + staticcheck (through `go tool`), an OpenAPI file served at `/api/docs` and compared with the routes by a test, and an alpine image running as a non-root user. New preset `gin-next-pg`.
- Go: `api migrate` applies goose migrations as its own step (compose `migrate` service, ECS task) under an advisory lock; `api serve` never migrates. Each migration runs in a transaction, so a failed one leaves nothing behind. The API shuts down on SIGTERM after finishing running requests.
- Go: the same contract as the other APIs (`/api/health`, `/api/items`, 400 for invalid input with the NestJS body, 404 and 500 in the same format). A test compares the GORM models with the migrated schema, since GORM does not check it; `AutoMigrate` is not used.
- Go with Sentry and with Expo: `sentry-go` (private by default: no headers, cookies, body, query or user) and a small CORS middleware driven by `CORS_ORIGINS`.
- CLI: `doctor` and `scaffold` check for Go (`go version`, 1.27.5 or newer) when the backend is Gin. `go mod tidy` runs after the packs are written.
- CLI: every pinned tool of `versions.json` is a version placeholder (`__GO_VERSION__`, `__ALPINE_VERSION__`, ...) without code per tool.
- CI: `scaffold-e2e` generates `gin-next-pg`, `gin-vite-sentry` and `gin-nuxt-expo-sentry`, deploys `gin-next-pg` to the fake VPS (A5b, with a broken goose migration) and checks the Terraform and the deploy scripts of `gin-vite-aws` (A5c).
- `cc` plugin: `scaffold`, `infra` and `dev-project-setup` know the Go API; three new eval cases.

### Changed
- `docs/runbook-deploy.md` (and the AWS one) explain goose, only in Gin projects: the files of the other stacks do not change.
- CLI: `dependabot.yml` lists `gomod` at `/apps/api` for a Go monorepo.
- `scripts/stacks-check.mjs` skips pins that are not npm packages (`go`, `alpine`, `java`, ...), which npm would report against unrelated packages.

### Operations
- Gin projects need Go 1.27.5 on the machine for `pnpm dev/test/build` (Docker images build with their own); staticcheck is downloaded by `go tool` on first use. `.env` gains no variable.
- Windows: the `pnpm` scripts of the Go API use `sh` and `test`; use WSL or Git Bash.

## 0.12.0

### Added
- CLI: Spring Boot (Java 25, Maven) is a tested backend (T1). `language: java` with `backend.framework: spring-boot` generates `apps/api` with Spring Data JPA / Hibernate, Flyway, JUnit and JaCoCo, springdoc at `/api/docs`, and the same `/api/health` and `/api/items` contract as the NestJS and FastAPI backends (invalid input answers 400 with the same body, a number or boolean title is refused). New preset `spring-next-pg`. It works with every web app, Expo, Sentry (`sentry-spring-boot-4`), `vps-compose` and `aws-ecs`; `add sentry`, `add mobile expo`, `add deploy aws-ecs` and `update` work on it.
- Spring: `DATABASE_URL` keeps its `postgresql://user:password@host:port/db` form; the app turns it into the JDBC settings itself, so compose, Terraform and the deploy scripts are unchanged. Flyway runs only as its own step (`java -jar app.jar --spring.profiles.active=migrate`: the `migrate` service on a VPS, the one-off task on AWS), never when the production app starts; `pnpm dev` migrates on start. A failed migration is rolled back on PostgreSQL and needs no repair.
- CLI: `doctor` and `scaffold` check for a JDK (`javac`, 25 or newer) when the backend is Spring Boot. The Maven wrapper (`mvnw`, scripts only) downloads Maven on first use.
- CLI: on AWS the api task gets 1024 MiB for Spring Boot (512 for the other backends), set as `api_memory` in `terraform.tfvars`; about 4-5 USD a month more for `dev`.
- `cc` plugin: `scaffold`, `infra` and `dev-project-setup` know the Java API; three new eval cases.

### Changed
- `docs/runbook-deploy.md` (and the AWS one) explain Flyway next to Prisma and Alembic. `update` offers the new text; the hash of the file changes for every project.
- CLI: `dependabot.yml` lists each place of a monorepo with its own directory: `npm` at `/`, and `uv` (Python) or `maven` (Java) at `/apps/api`.

### Fixed
- CLI: `--help` lists `deploy aws-ecs` among the modules of `add`.
- CLI: a FastAPI project got a `pip` entry at `/` and no entry for the web apps in `dependabot.yml`.
- CLI: `detect` recognises JUnit through the split starters of Spring Boot 4 (`spring-boot-starter-webmvc-test`).

### Operations
- Spring Boot projects need a JDK 25 on the machine for `pnpm dev/test/build` (Docker images build with their own). `.env` gains no variable. The Docker image of the api is larger than the Node or Python ones (a JRE).
- Windows: `pnpm` scripts of the Java API call `sh ./mvnw`; use WSL or Git Bash.

### Not verified yet
- Spring on AWS: Terraform and the deploy scripts are checked like the other backends (`terraform test`, the fake `aws` CLI), nothing ran on a real account, and the 60 s start-up grace period of the api service has not been tried with a JVM on 0.25 vCPU.

## 0.11.0

The AWS target has not run on a real AWS account yet (see "Not verified yet"); try it in a sandbox first, with `docs/aws-sandbox-checklist.md`.

### Added
- CLI: AWS ECS Fargate with Terraform is a tested target (T1). `infra.target: aws-ecs` with `infra.iac: terraform` generates `infra/terraform` (a `bootstrap` for the state bucket and the GitHub OIDC provider, a `modules/app` with VPC, load balancer, ECS, RDS PostgreSQL, ECR, Secrets Manager and a deploy role per environment, and one `envs/<env>` directory per environment), tests of the module with a mock provider (`terraform test`, no AWS account), a deploy workflow that signs in with OIDC (no access key in GitHub), `scripts/aws-deploy.sh` (database snapshot, migration in a one-off task, services, health check) and `scripts/aws-rollback.sh`, a `terraform.yml` check workflow, and `docs/runbook-deploy.md`. New preset `nest-next-aws`.
- CLI: `cc-ai-stack add deploy aws-ecs` adds it to a project whose `infra.target` is `none` or `auto`. `update` keeps `infra/terraform/modules`, `bootstrap` and `.tflint.hcl` up to date and never touches `infra/terraform/envs`.
- CLI: `doctor` checks for `terraform` (or `tofu`) and `aws` when the target is `aws-ecs`; `detect` recognises an `aws_ecs_service` in `*.tf`.
- `cc` plugin: `infra` and `dev-deploy` know the AWS pipeline (`terraform apply` is a gate of its own; the agent holds no AWS credentials); `infra-reviewer` has an AWS checklist; the guard hook asks before `terraform destroy`, `apply -auto-approve`, `aws rds delete-db-*` and similar; three new eval cases.

### Operations
- **Terraform changes**: a new CLI can change `infra/terraform/modules`. After `update`, run `terraform plan` in each environment and read it before `apply`: a change can replace resources, the database included. `update` prints a reminder.
- First time on AWS: `docs/runbook-deploy.md` lists the order (bootstrap, `terraform apply` per environment, GitHub Environment variables, required reviewers on `prod`). Costs are about 45-55 USD a month for `dev`; `prod` with a NAT gateway costs more.
- Non-dev environments refuse plain HTTP unless `allow_plain_http = true` or a `domain` is set; `prod` has deletion protection, a final snapshot and `prevent_destroy` on the database.

### Not verified yet
- Nothing here has run on a real AWS account: the Terraform is checked with `fmt`, `validate`, `tflint`, `trivy` and `terraform test` on Terraform and OpenTofu, and the deploy scripts against a fake `aws` CLI. In particular the IAM permissions of the deploy role (for example `CreateDBSnapshot` with copied tags) are unproven.

## 0.10.0

Projects that already exist can now take later fixes and new parts.

### Added
- CLI: `cc-ai-stack update` brings the CI, deploy scripts and other infrastructure files of a project up to the CLI version, on its own branch. Your edits are merged; overlapping ones are left as conflict markers (exit code `2`), and a file that cannot be merged gets the new version in `.claude-stack/pending/`. Nothing is committed.
- CLI: `cc-ai-stack add` brings Sentry (`add sentry`), an Expo app (`add mobile expo`), another agent (`add agent <id>`) or a dependency bot (`add dependency-bot <renovate|dependabot>`) into an existing project, keeping your edits. Without a module it lists them. Sentry and Expo need a project built by `scaffold`.
- CLI: `.claude-stack/managed.json` records the CLI version that wrote the files (`generator.version`) for `update` and `add`. Older CLIs ignore it.
- `cc` plugin 0.10.0: `dev-workflow`, `scaffold`, `infra` and `dev-project-setup` use `cc-ai-stack add` instead of writing Sentry, an Expo app or a dependency bot by hand; `next` finds what `update` or `add` left to resolve; two new eval cases.
- Package `create-cc-ai-stack`: `npm create cc-ai-stack@latest my-app` does what `cc-ai-stack init my-app` does.
- Releases run from a manual GitHub Actions workflow (`release.yml`) with npm trusted publishing, provenance and an approval step; see `docs/releasing.md`.

### Operations
- After `update` or `add`, commit `.claude-stack/base/` with the changes if it was created: later updates merge your edits against it.
- After `add`, run `pnpm install` (FastAPI: also `uv lock --directory apps/api`) and set the new variables it lists.
- Projects created by 0.9.0 or earlier can be updated with `npx cc-ai-stack@latest update`, as long as what the tool wrote was committed once.

## 0.9.0

### Added
- CLI 0.9.0: Vue + Vite and Nuxt are tested stacks (T1). New presets `nest-vue-pg` and `nest-nuxt-pg`; `scaffold` generates `apps/web` in Vue with the same screen, API contract, root commands, end-to-end test and `vps-compose` deploy as the React stacks, with NestJS or FastAPI and with or without Expo. Vue + Vite is built to static files served by nginx; Nuxt runs as a Node server. `detect` recognises `nuxt.config.*` and the Sentry Vue and Nuxt packages.
- With `infra.observability: sentry`, the Vue and Nuxt apps report errors too (`VITE_SENTRY_DSN`, `NUXT_PUBLIC_SENTRY_DSN`; the Nuxt server reads `SENTRY_DSN`). Empty keeps it off.
- `cc` plugin 0.9.0: the `scaffold`, `infra` and `dev-project-setup` skills know Vue and Nuxt; two new eval cases.

### Operations
- Nuxt fixes `API_URL` and `NUXT_PUBLIC_SENTRY_DSN` when the image is built; changing either needs a rebuild.

### Not verified yet
- The Sentry setup of the Vue and Nuxt apps has not been tried against a real Sentry account.

## 0.8.1

### Fixed
- CLI 0.8.1: FastAPI projects got `apps/api/src/app/._init__.py` instead of `__init__.py` (since 0.7.0). In a project that already exists, rename that file.

## 0.8.0

### Added
- CLI 0.8.0: Expo (React Native) is a tested stack (T1), next to the web app. New preset `nest-next-expo-pg`; `scaffold` generates `apps/mobile` (Expo Router, jest-expo) calling the same API, covered by the root `pnpm` commands, with `eas.json` and, with GitHub Actions, a `mobile-release.yml` that runs only by hand and never submits to a store. `type: web-mobile` is accepted. `detect` finds Expo projects; `doctor` hints at a missing Android or iOS toolchain.
- With a mobile app, the API accepts the browser origins listed in `CORS_ORIGINS` (empty by default, never in the production compose file), so Expo web can call it in development.
- With `infra.observability: sentry`, the Expo app reports errors too (`EXPO_PUBLIC_SENTRY_DSN`, empty keeps it off). No breadcrumbs, sessions or URL queries are sent, and source maps are not uploaded.
- `cc` plugin 0.8.0: the `scaffold`, `infra`, `dev-deploy` and `dev-project-setup` skills know Expo and gate every mobile release; three new eval cases.

### Not verified yet
- The Expo app has been run on a phone, not on a simulator or emulator, and no build has run on EAS.
- Sentry has not been tried against a real Sentry account, and the native part of the mobile SDK has not been compiled.

## 0.7.0

### Added
- CLI 0.7.0: FastAPI is a tested stack (T1), with Python, SQLAlchemy and pytest. New preset `fastapi-next-pg`; `scaffold` generates `apps/api` (FastAPI, SQLAlchemy 2, Alembic, ruff, mypy, pytest) in the same pnpm + Turborepo monorepo, with the same API contract, root commands, CI and `vps-compose` files as the NestJS stacks. `doctor` checks `uv` for these projects. Its deploy pipeline passes the same fake-VPS run as the NestJS one: deploy, redeploy, rollback and a failing migration.
- With `infra.observability: sentry`, `scaffold` adds Sentry to the API (NestJS or FastAPI) and the web app (Next.js or React + Vite). An empty DSN keeps it off, and by default no bodies, headers, cookies, user data, URL queries or breadcrumbs are sent. Each app carries a test that sends one error to a fake transport. The browser DSN is built into the web image from a GitHub repository variable. Source maps are not uploaded.
- The deploy runbook says what to do when a migration fails (`prisma migrate resolve` for NestJS; Alembic undoes it).
- `scripts/deploy.sh`: a migration that fails is now reported as failing during the migration, with the previous release still running, instead of "after the migration" with advice to roll back.
- `cc` plugin: the `scaffold`, `dev-project-setup` and `infra` skills know the FastAPI stack, with one new eval case each.

### Changed
- `scaffold` now names the tested value next to each unsupported manifest field.

### Fixed
- NestJS projects answered 500 to an item title containing a NUL character, which PostgreSQL cannot store; they now answer 400.
- `scripts/ci-deploy.sh` did not copy `.env.prod.example` to the server, although the first deploy asks you to copy it there.
- The deploy runbook now says to open ports 80/443, to scan the host key with `-p` on a non-default ssh port, and how `DEPLOY_PATH` names the Compose project.
- `cc` plugin: `dev-deploy` also checks repository variables and uses the generated pipeline's environments (`main` to dev, `v*` to prod).

### Not verified yet
- The deploy pipeline has still not run on a real VPS, with real GHCR or with real DNS and TLS; only the fake VPS.
- Sentry has not been tried against a real Sentry account.

## cc plugin 0.6.1

### Fixed
- Hooks failed with exit 127 when `node` was not on the `PATH` of the app that started Claude Code (nvm and similar with an IDE or desktop launcher), which silently left the guard off. A small `sh` launcher now finds Node, or says that the guard did not run.

## 0.6.0

### Added
- CLI 0.6.0: for `infra.target: vps-compose`, `scaffold` now generates a production deploy: `docker-compose.prod.yml` (images from a registry, `restart` policies, healthchecks, one-off `migrate` service, only Caddy publishes ports), `Caddyfile` (automatic TLS, plain HTTP while `DOMAIN` is empty), `scripts/{deploy,backup,rollback,ci-deploy}.sh` (lock, verified `pg_dump` before the migration, health check through the proxy, rollback that never touches the database), a real `.github/workflows/deploy.yml` (build, GHCR, ssh with a checked host key; `main` deploys dev, a `v*` tag deploys prod, prod waits for reviewers) limited to the environments in `infra.envs`, and `docs/runbook-deploy.md` (en/vi). Other targets keep the disabled `deploy.yml` and say that no pipeline is generated. Generated CI scans for secrets with gitleaks; `.env.prod.example` is no longer git-ignored.
- `cc` plugin 0.6.0: the `infra` skill (`docs/infra.md`: environments, topology, secrets by name, pipeline, backup and restore, observability, cost) and the read-only `infra-reviewer` agent; `architecture` keeps only a summary and `kickoff` hands infrastructure to `infra`; `dev-deploy` deploys through the project's own workflow when it has one.
- `cc` plugin hook guard: asks before commands that destroy data - `docker compose down -v` and other volume removal (also against a remote docker host), `prisma migrate reset`, `DROP DATABASE/SCHEMA` and `TRUNCATE` through `psql`, `git reset --hard`, `git clean -f`, `git checkout -- .`, `git restore .`. A `_test` database on localhost is exempt.
- `cc-quality` 0.1.0, a separate optional plugin: `security-audit` (dependencies, secrets, OWASP-style review; report only) and `web-quality` (axe and Lighthouse on a running frontend; report only).
- Evals for every skill (68 cases), checked for structure on every pull request: valid graders, a fixture that builds offline, at least three cases per skill with one that expects the skill to fire and one that expects it to stay silent.
- CI job `deploy` (A5b): a freshly generated project is deployed with its own scripts to a fake VPS (sshd and Docker in a container): wrong host key refused, deploy, redeploy, new tag, rollback with a different image, backups kept and readable, data and `.env` unchanged.

### Changed
- `dev-bugfix` no longer changes application code for a report it cannot reproduce; it states the hypothesis and asks for the data.

### Not verified yet
- The pipeline has not run on a real VPS, with real GHCR or with real DNS and TLS; only the fake VPS in CI.
- Behaviour evals for the 45 new cases: 41 passed on their latest run (91%), one run each, combined over several runs; 4 are still graded as failed. The 23 older cases were not rerun.
- Sentry wiring for `infra.observability: sentry` is not generated yet (`SENTRY_DSN` is passed through and empty disables it).

### Added (earlier, unreleased)
- CLI 0.5.0: `backlog sync` creates labels, milestones and GitHub issues from an approved `docs/backlog.md` (dry run by default, no duplicates on rerun). `cc` plugin: the `backlog` skill; `kickoff`, `onboard`, `dev-workflow` and the transition table use it.
- `init` writes `.github/pull_request_template.md`, issue forms (task, bug) and Dependabot or Renovate config for GitHub projects; `adopt` level 1 adds the templates only when the repository has none; generated `ci.yml` cancels superseded runs.
- `cc` plugin hooks: a guard for catastrophic commands and `.env*` files, auto format of edited files, a session start hint; optional manifest key `ai.hooks.format`.
- CLI 0.4.0: `detect`, `adopt` and `remove` for existing projects.
- `cc` plugin 0.4.0: the `onboard` skill; `kickoff` and `scaffold` leave adopted projects alone.
- `cc` plugin 0.1.0: the `dev-*` skills (translated to English, with Vietnamese trigger phrases), the `independent-reviewer` agent, and the new `next` skill with the shared next-step transition table.
- Plugin marketplace manifest, `scripts/validate.sh` with its self-test, and the `validate` CI workflow.
- Placeholder npm package `cc-ai-stack` 0.0.1; 0.0.2 adds usage documentation and package metadata.
- CLI 0.3.0, fixes from the pilot: a double click no longer creates two items in generated projects; the project profile lists every declared choice and both test runners; `.idea/` is ignored.
- CLI 0.2.0: `scaffold` command with tested stack packs; plugin 0.3.0 with the `scaffold` skill; nightly scaffold end-to-end workflow.
- The GitHub owner is now `kiemtn-98`; every reference, including the marketplace that `init` declares, was updated.
- `cc` plugin 0.2.0: `kickoff`, `discovery` and `architecture` skills and the `architect` agent; the transition table is now checked for commands without a skill.
- CLI `init` (0.1.0): questions in English or Vietnamese, presets `nest-next-pg` and `nest-react-pg`, `--config`, `--yes`, `--force`.
- CLI foundation: `doctor` command, manifest schema (`schemaVersion: 1`), safe file writer with `.claude-stack/managed.json`, and a `cli` CI job.
