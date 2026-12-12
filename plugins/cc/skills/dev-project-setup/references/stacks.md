# Tool suggestions per stack

Only a starting point. Tools the project already uses win, and check the current version before installing.

| Stack | Unit | Integration | E2E | Typecheck, contract |
|---|---|---|---|---|
| Python, FastAPI | pytest | pytest + httpx + real test DB | Playwright | mypy or pyright; TS types from OpenAPI |
| Python API in a pnpm monorepo (`apps/api/pyproject.toml` + `package.json`) | pytest through the package scripts (`pnpm test`), `uv` for dependencies, never a global `pip install` | `pnpm test:e2e` against the `_test` database | Playwright | `pnpm typecheck` (mypy), `pnpm lint` (ruff) |
| Python, Django | pytest-django | Django test client | Playwright | mypy |
| Node, NestJS | Jest | Jest + Supertest + real test DB | Playwright | `tsc --noEmit`; types from Swagger |
| Node, Express | Vitest or Jest | Supertest | Playwright | `tsc --noEmit` |
| Next.js, React | Vitest or Jest; Testing Library for components | Mock the API at network level | Playwright | `tsc --noEmit` |
| Vue + Vite | Vitest + Vue Test Utils, not React Testing Library | Mock the API at network level | Playwright | `vue-tsc --build` |
| Nuxt (`nuxt.config.ts`) | Vitest + Vue Test Utils; `@nuxt/test-utils` only for components that rely on auto-imports or Nuxt runtime | Mock the API at network level | Playwright | `nuxt typecheck` (needs `vue-tsc`) |
| Go | `go test` | `go test` + testcontainers | Playwright | `go vet` |
| Go API in a pnpm monorepo (`apps/api/go.mod` + `package.json`) | `go test` through the package scripts (`pnpm test`, coverage threshold in `scripts/coverage.sh`), never a global golangci-lint (`pnpm lint` is gofmt + staticcheck through `go tool`) | `pnpm test:e2e` (`go test -tags e2e`) against the `_test` database that `pnpm db:up` starts, so no Testcontainers | Playwright | `pnpm typecheck` (`go vet`), `pnpm lint` |
| Java, Spring | JUnit 5 | Spring Boot Test + Testcontainers | Playwright | Compiler |
| Java API in a pnpm monorepo (`apps/api/pom.xml` + `package.json`) | JUnit through the package scripts (`pnpm test`, JaCoCo threshold), Maven only through the wrapper (`sh ./mvnw`; the file is not executable), never a global install | `pnpm test:e2e` (`*IT` classes, failsafe) against the `_test` database that `pnpm db:up` starts, so no Testcontainers | Playwright | `pnpm typecheck` (compile), `pnpm lint` (Spotless) |
| PHP, Laravel | PHPUnit or Pest | Laravel HTTP tests | Playwright or Dusk | PHPStan |
| Ruby, Rails | RSpec or Minitest | Request specs | Playwright or Capybara | Sorbet if in use |
| Expo, React Native (`apps/mobile/app.json`) | jest-expo + React Native Testing Library, not Vitest | Mock `fetch` in the screen tests; `expo export` proves the app bundles | Maestro on a simulator or device if needed; Playwright covers Expo web only, never the native app | `tsc --noEmit`, `expo-doctor` |
| Terraform (`infra/terraform`, `infra.target: aws-ecs`) | `terraform test` with a mock provider (`modules/app/tests`), no AWS account | `terraform validate` per root module | none: a real apply is a person's job (see `docs/runbook-deploy.md`) | `terraform fmt -check -recursive`, `tflint --recursive`, `trivy config` |
| Flutter, mobile | `flutter test` | Integration test | Patrol or Maestro | `flutter analyze` |

## E2E with SSO login

Do not automate a real provider's login or use real accounts. Usual approach: a fixture creates a fake user in the test DB, signs a token with the test secret, and loads it into `storageState` or a cookie.

## CI on PRs

Minimum: install from the lockfile, typecheck, lint, unit, integration with its own service database, e2e if fast enough. Read existing workflows first; one may already deploy on merge.

## Compact output flags for agents

Goal: one verdict line on pass, only failures otherwise. Check flags against the installed version before writing them into the profile.

| Tool | Suggestion |
|---|---|
| pytest | `-q --tb=short -W ignore -p no:cacheprovider`; subset: `-k <word>`, `--lf`, `-x` |
| Vitest | `--reporter=dot`; per file: `vitest run <file>`; `related <file>` |
| Jest | `--silent`; `--findRelatedTests <file>`; `--onlyChanged` |
| Playwright Test | `--reporter=line` (or `dot`), plus `--last-failed` |
| Go | `go test ./... 2>&1 \| tail -n 30`; `-run <name>` |
| TypeScript | `tsc --noEmit` already prints only errors |
| Other | Filter with `tail`, `grep` capped by `head`. Write the full log to a temp file and read it only when needed |

Run the whole suite once before reporting done and in CI, not after every edit.
