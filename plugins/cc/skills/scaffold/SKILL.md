---
name: scaffold
description: Generate the base code of a new project from its manifest and prove it works (install, lint, tests, build, containers). Use after the architecture is approved, or when the user says "scaffold the project", "generate the base code", "set up the monorepo", "dựng base code", "tạo khung dự án", "scaffold dự án". Not for adding a feature or module to code that already exists (use dev-workflow).
---

# Scaffold the base code

Tested stack packs cover only a fullstack monorepo (pnpm + Turborepo) with PostgreSQL, a REST API, Playwright, and Next.js, React + Vite, Nuxt or Vue + Vite (TypeScript, ESLint + Prettier) in front of one of these backends, with or without an Expo app (`mobile: expo`, `type` `fullstack` or `web-mobile`). Anything else is step 2b.

| Backend | `language` | `data.orm` | `workflow.unit` | Needs |
|---|---|---|---|---|
| NestJS | typescript | prisma | jest | |
| FastAPI | python | sqlalchemy | pytest | `uv` (it downloads Python itself); CLI 0.7.0 or later |
| Spring Boot | java | hibernate | junit | A JDK 25 (not only a JRE; Maven comes with the project); CLI 0.12.0 or later |
| Gin | go | gorm | go-test | Go 1.27.5 or newer (`go version`); CLI 0.13.0 or later |

The root commands are the same for all of them: the Python API is a package of the pnpm workspace whose scripts call `uv` (do not install anything with `pip`), and the Java API is one whose scripts call the Maven wrapper `./mvnw` (do not install Maven, and do not call Spring Initializr or write the Java files by hand). Flyway runs as its own step (`pnpm db:migrate`, profile `migrate`), never when the production API starts; `pnpm dev` migrates on its own. The Go API is one whose scripts call `go` (do not run `go mod init` or write the Go files by hand; the CLI runs `go mod tidy` itself, which needs network access and, behind a proxy, `GOPROXY`); goose runs as its own step (`pnpm db:migrate`, which is `api migrate`) and GORM never creates tables (`AutoMigrate` is not used).

`frontend.framework: nuxt` or `vue-vite` needs CLI 0.9.0 or later. `apps/web` then is Vue with the same screen, API contract and e2e file as the React stacks; `nuxt` is a Node server on port 3000 (like Next.js), `vue-vite` a static build served by nginx. Do not write it by hand.

With `mobile: expo` (CLI 0.8.0 or later) the same command also generates `apps/mobile` (Expo Router, jest-expo, `eas.json`, and `mobile-release.yml` with GitHub Actions). Do not write it by hand. The root `pnpm` commands include it; add `pnpm --filter mobile run doctor` to step 3. No Android SDK, Xcode or Expo account is needed to scaffold. Running it on a device, the API address and EAS builds are in `apps/mobile/README.md`.

## Step 1: Check

1. Read `.claude-stack/project.yaml`. Without it, suggest `npx cc-ai-stack@latest init --force` and stop. With `origin: adopt` the code already exists: do not scaffold; suggest `onboard`.
2. If `docs/prd.md` exists with requirements but the architecture is not Approved (`Đã duyệt`), say so and ask whether to go back to `architecture` or to scaffold anyway. If the architecture is Approved but `docs/infra.md` is missing and `infra.target` is `vps-compose` or `aws-ecs`, suggest `infra` first (the deploy files come from it); scaffold anyway only if the user says so.
3. If `apps/`, `package.json` or other application code exists, do not generate over it. Say what is there and ask. To add Sentry or an Expo app to a project that was scaffolded, use `npx cc-ai-stack@latest add sentry` or `add mobile expo` (CLI 0.10.0 or later; `--dry-run` first), not `scaffold` or hand-written code.
4. Run `npx cc-ai-stack@latest scaffold --dry-run`. It lists the generators and overlays, or the fields without a tested pack, and what is left for later.

Show that list in a few lines and run the real thing only after the user agrees (it downloads packages).

## Step 2a: Tested stack

1. `npx cc-ai-stack@latest scaffold`
2. Copy `.env.example` to `.env` if there is none. Check the ports are free first (`DB_PORT`, `DB_TEST_PORT`, `API_PORT`, `WEB_PORT`); if taken, change them and the matching URLs. Never stop someone else's process or container.

## Step 2b: No tested pack

Follow `references/ai-guided.md`. Say plainly that there is no tested overlay.

## Step 3: Verify

In order, stopping at the first failure. Commands for the tested stack:

1. `pnpm install`
2. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
3. `pnpm db:up && pnpm test:e2e`
4. `pnpm --filter web exec playwright install chromium && pnpm e2e`
5. `docker compose up -d --build --wait`, then request `/api/health` through the web port, then `docker compose down` (without `-v`).

Fix failures with the `dev-bugfix` approach. Never weaken or skip a test, lower the coverage threshold, or approve an install script you cannot explain. Known problems: `references/troubleshooting.md`.

## Step 4: Record

- Check that "Commands" in the project profile of `CLAUDE.md` matches what ran; correct it.
- Report each step as passed, failed or not run, with test counts and coverage.
- List what was declared but not generated as the first backlog tasks.
- Ask before committing. The commit must include the lockfile, because CI installs with `--frozen-lockfile`.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
