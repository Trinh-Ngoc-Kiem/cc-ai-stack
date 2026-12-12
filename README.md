# cc-ai-stack

[Tiếng Việt](README.vi.md) · English

> **Status: pre-alpha.** Available now: the CLI (`init`, `adopt`, `detect`, `remove`, `scaffold`, `update`, `add`, `backlog sync`, `doctor`) and the `cc` plugin (`/cc:kickoff`, `/cc:onboard`,
> `/cc:discovery`, `/cc:architecture`, `/cc:scaffold`, `/cc:backlog`, `/cc:next`, `/cc:dev-*`) plus the safety hooks. Everything marked _(planned)_ describes the
> target design and does not exist yet (see [`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md)).

A toolkit of **skills, workflows, sub-agents and project templates** for running software projects with AI coding agents
(primarily [Claude Code](https://claude.com/claude-code)) — from the first idea to production:

```
Discovery → Architecture & infra → Scaffold → Backlog → Plan → Code → Test → Review → Deploy
```

- **One command** to start a new project, with questions about stack, infrastructure and task management.
- **One command** to adopt an existing project, without touching your application code.
- **Next-step guidance** after every step: which model to use, when to `/clear`, which command to run next.
- **Human approval gates** at the decisions that matter (requirements, architecture, plan, production deploy).
- **Bilingual** (English / Tiếng Việt) CLI, templates and docs.

## Requirements

| Tool | Needed for |
|---|---|
| Node.js ≥ 20.12 (`scaffold` and generated projects: 22.22.3+, 24.15+ or 26+), pnpm via `corepack enable` | CLI, TypeScript stacks |
| Git | everything |
| [Claude Code](https://docs.claude.com/en/docs/claude-code) | AI steps (`/cc:*` commands) |
| GitHub CLI `gh` (logged in) | creating repos, issues, PRs |
| Docker + Docker Compose | local DB, tests, deploy (T1 stack) |
| [uv](https://docs.astral.sh/uv/) 0.13.13+ | FastAPI projects only; it downloads Python itself |
| JDK 25 (e.g. [Temurin](https://adoptium.net/)) | Spring Boot projects only; Maven comes with the project (`mvnw`) |
| [Go](https://go.dev/doc/install) 1.27.5+ | Gin projects only; `go mod tidy` runs while scaffolding and needs the network |

Run `npx cc-ai-stack doctor` to check them.

## Quick start

### New project

```bash
npx cc-ai-stack@latest init my-app          # interactive questions (stack, infra, tasks, language…)
cd my-app
claude                                       # then inside Claude Code:
/cc:kickoff                                  # PRD → architecture (ADR) → infra → scaffold → backlog
```

Non-interactive: `npx cc-ai-stack init my-app --preset nest-next-pg --yes`

`npm create cc-ai-stack@latest my-app` does the same as `init`; options go after `--`.

### Existing project

```bash
cd existing-repo
npx cc-ai-stack@latest adopt --dry-run       # preview what would be added
npx cc-ai-stack@latest adopt                 # works on branch chore/adopt-cc-ai-stack
claude
/cc:onboard                                  # optional: architecture as-is, test baseline, adoption report
```

`adopt` never overwrites your files: it only adds a marked block to `CLAUDE.md` / `AGENTS.md`, merges
`.claude/settings.json`, and records everything in `.claude-stack/managed.json` so `cc-ai-stack remove` can undo it.
It needs a git repository with a clean working tree, commits on its own branch and never pushes. If you commit
`.claude/settings.json`, everyone on the team is asked to trust the marketplace the first time they open `claude`.

### Keep a project up to date, or add a part later

```bash
npx cc-ai-stack@latest update --dry-run      # newer CI, deploy scripts and other managed files
npx cc-ai-stack@latest add                   # list the modules
npx cc-ai-stack@latest add sentry            # or: add mobile expo | add agent codex | add dependency-bot renovate | add deploy aws-ecs
```

Both need a clean git working tree, work on their own branch, merge your edits (conflict markers and exit code `2`
where they overlap) and commit nothing. A file that cannot be merged is left as it is, and the new version is put in
`.claude-stack/pending/` for you to merge. `update` leaves your code and `package.json` alone; `add sentry` and
`add mobile expo` need a project built by `scaffold`, and only change what the module needs. From 0.10.0.
The AWS target (0.11.0) has not run on a real AWS account yet: try it in a sandbox first (`docs/aws-sandbox-checklist.md`). `add deploy aws-ecs` (from 0.11.0) only works while `infra.target` is `none` or `auto`; a project that deploys to a VPS is not switched. After `update`, run `terraform plan` in each environment before `apply`: a change of the Terraform module can replace resources such as the database. `infra/terraform/envs/**` is yours and is never overwritten.

### Plugin only (skills without the CLI)

```
/plugin marketplace add kiemtn-98/cc-ai-stack
/plugin install cc@cc-ai-stack
```

### Optional quality plugin

`cc-quality` is separate so that people who do not need it pay no context for it. It has two read-only skills: `security-audit` (dependencies, secrets, OWASP-style code review, report in `docs/`) and `web-quality` (axe and Lighthouse on a running frontend). Neither changes code.

```
/plugin install cc-quality@cc-ai-stack
```

## CLI commands

| Command | What it does |
|---|---|
| `init [dir]` | Ask questions → write `.claude-stack/project.yaml`, `CLAUDE.md`, `AGENTS.md`, `.claude/`, `docs/` → `git init`; the plugin is declared in `.claude/settings.json` |
| `init --preset <name> \| --config <file> \| --yes \| --lang vi\|en` | Non-interactive / preset / language |
| `adopt [dir]` | Integrate into an existing repo. Flags: `--level 0\|1\|2`, `--dry-run`, `--yes`, `--no-branch` |
| `detect [dir]` | Print the detected stack with evidence; writes nothing |
| `scaffold [--dry-run]` | Generate the base code for a recommended stack with pinned generators and tested overlays |
| `backlog sync [--apply] [--repo owner/name]` | Create labels, milestones and issues on GitHub from the approved `docs/backlog.md`. Dry run by default; writes the issue numbers back, so a second run creates nothing |
| `doctor` | Check required tools and logins |
| `add [module] [id]` | Add Sentry, an Expo app, another agent or a dependency bot to an existing project; without a module, list them. Flags: `--dir`, `--dry-run`, `--yes`, `--no-branch` |
| `update [dir]` | Bring the files this tool manages up to this version, keeping your edits. Flags: `--dry-run`, `--yes`, `--no-branch` |
| `remove` | Remove everything cc-ai-stack added (asks about files you changed) |

Presets: `nest-next-pg` (NestJS + Next.js + PostgreSQL/Prisma), `nest-react-pg` (NestJS + React/Vite + PostgreSQL/Prisma), `nest-nuxt-pg` and `nest-vue-pg` (`nest-react-pg` with Nuxt or Vue + Vite), `fastapi-next-pg` (FastAPI + Next.js + PostgreSQL/SQLAlchemy), `spring-next-pg` (Spring Boot + Next.js + PostgreSQL/JPA + Flyway, needs JDK 25), `gin-next-pg` (Gin + Next.js + PostgreSQL/GORM + goose, needs Go 1.27.5), `nest-next-expo-pg` (`nest-next-pg` plus an Expo app in `apps/mobile`), `nest-next-aws` (`nest-next-pg` deployed to AWS ECS Fargate with Terraform).

## Claude Code commands (`/cc:*`)

| Command | Step | Suggested model |
|---|---|---|
| `/cc:next` | "What now?" — reads project state and prints the next step | any |
| `/cc:kickoff` | Orchestrates a new project: discovery → architecture → infra → scaffold → backlog | opus |
| `/cc:onboard` | Existing project: architecture as-is, ADR-0000, test baseline, adoption report | opus |
| `/cc:discovery` | Idea → `docs/prd.md` + open questions | opus |
| `/cc:architecture` | PRD → options, ADRs, C4 diagram | opus |
| `/cc:infra` | Environments, secrets, deploy pipeline, backup, cost in `docs/infra.md`, checked by the `infra-reviewer` agent | opus |
| `/cc:scaffold` | Official generators + tested overlay (lint, test, Docker, CI) | sonnet |
| `/cc:backlog` | Epics and tasks sized S/M/L with acceptance criteria in `docs/backlog.md`; after approval and your confirmation, GitHub issues | opus |
| `/cc:dev-workflow` | Per-task flow: size the task, route to the steps below | opus |
| `/cc:dev-test-matrix` | Test-case matrix + ambiguities, for your approval | opus |
| `/cc:dev-implement` | Tests first, implement until green, exploratory browser test | sonnet |
| `/cc:dev-review` | Independent read-only review (sub-agent) | sonnet (sub-agent uses opus) |
| `/cc:dev-bugfix` | Reproduce with a failing test → fix → record the missed case | sonnet |
| `/cc:dev-deploy` | Safe deploy dev → (staging) → prod with confirmation gates | sonnet |
| `/cc:dev-project-setup` | Build the "Project profile" in `CLAUDE.md` | sonnet |
| `/cc:dev-token-efficiency` | Keep context and cost low in long sessions | any |

Skills also trigger from natural language (English or Vietnamese), e.g. "plan this feature", "lên plan cho REQ này".

## Typical flow and next-step guidance

Every step ends with a block like this:

```
── Next step ──────────────────────────────────
✔ Done:     Plan approved → docs/plan-login.md
→ Next:     Implement the plan
  Model:    /model sonnet
  Session:  /clear  (plan and matrix are saved in docs/)
  Command:  /cc:dev-implement docs/plan-login.md
  Re-read:  docs/plan-login.md, docs/test-matrix-login.md
───────────────────────────────────────────────
```

| After | Next | Model | `/clear`? |
|---|---|---|---|
| `init` / `adopt` | `/cc:kickoff` / `/cc:onboard` | opus | new session |
| PRD approved | `/cc:architecture` | opus | yes |
| Architecture approved | `/cc:infra` | opus | yes |
| Infrastructure approved | `/cc:scaffold` | sonnet | yes |
| Scaffold green | `/cc:backlog` | opus | yes |
| Backlog synced | `/cc:dev-workflow #<issue>` | opus | yes |
| Matrix + plan approved | `/cc:dev-implement` | **sonnet** | **yes** |
| Implementation green | `/cc:dev-review` → PR | sonnet | no |
| PR merged | `/cc:dev-deploy` | sonnet | yes |
| Deploy done | `/cc:next` (next task) | opus | yes |

Rule of thumb: **opus** for thinking and deciding (requirements, architecture, plans, reviews), **sonnet** for executing a
clear plan. **`/clear` whenever the step's output is saved in `docs/`** — switch model at the same time.

## What gets added to your project

```
.claude-stack/project.yaml     # stack manifest — the single source of truth for all skills
.claude-stack/managed.json     # files/blocks managed by cc-ai-stack (for update/remove)
CLAUDE.md                      # project rules + "Project profile" (marked cc-ai-stack block)
AGENTS.md                      # shared rules for Codex, Cursor, Gemini CLI, Copilot…
.claude/settings.json          # plugin enabled at project scope (see Hooks below)
.claude/test-checklist.md      # case types that were missed before
.github/                       # PR template, issue forms (task, bug), Dependabot/Renovate config (GitHub projects)
docs/                          # prd.md, adr/, architecture.md, plan-*.md, test-matrix-*.md, runbook.md
```

## Hooks

The `cc` plugin ships three hooks (Node ≥ 20). They use `node` from `PATH`, and otherwise look for nvm, fnm, Volta, asdf, mise, `/usr/local/bin` and Homebrew, because an IDE or desktop launcher often starts Claude Code without your shell's `PATH`. If none is found they do nothing but report a non-blocking error, **the guard included**.

| Hook | Where it runs | What it does |
|---|---|---|
| Guard | every project | Denies `rm -r` of `/` or your home directory, force push to `main`/`master`/the default branch, and file tools on `.env*` (`.env.example` and similar are fine). Asks before shell commands that read or write `.env*`, and before commands that destroy data: `docker compose down -v` and other volume removal, `prisma migrate reset` / `db push --force-reset`, `DROP DATABASE`/`DROP SCHEMA`/`TRUNCATE` through `psql`, `git reset --hard`, `git clean -f`, `git checkout -- .`, `git restore .`. A database on `localhost`/`db-test` whose name ends in `_test` can be reset without asking. |
| Format | projects with `.claude-stack/project.yaml` | Formats the edited file with the project's own Prettier or Biome (not Markdown). On after `init`, off after `adopt`; override with `ai.hooks.format: true` or `false`. |
| Session hint | same | Three lines at session start: branch, unfinished document, `/cc:next`. |

The guard is a best-effort reminder, **not a security boundary**. Turn it off with `"env": { "CC_AI_STACK_GUARD": "off" }`
in `.claude/settings.local.json`.

## Supported stacks

Only T1 has a tested overlay today. The T2 reference docs are _(planned)_; T2 and T3 are scaffolded AI-guided.

| Tier | Meaning | Examples |
|---|---|---|
| **T1** ★ | Tested overlay + preset, scaffolded nightly in CI | Python: FastAPI, PostgreSQL/SQLAlchemy + Alembic, pytest. Java 25: Spring Boot, PostgreSQL/JPA + Flyway, JUnit, Maven. Go 1.27: Gin, PostgreSQL/GORM + goose, go test, staticcheck. TypeScript: NestJS, Next.js, React + Vite, Nuxt, Vue + Vite, PostgreSQL/Prisma, pnpm + Turborepo, Docker Compose on VPS (Caddy, GHCR, deploy and rollback scripts, GitHub Actions deploy workflow), AWS ECS Fargate + RDS with Terraform (OIDC deploy workflow, snapshot before each migration, rollback script; verified without an AWS account, not yet on a real one), GitHub Actions, Expo (React Native) next to the web app with a manual EAS build workflow, Sentry (API, web and mobile) |
| **T2** (beta) | Reference docs for skills; overlay planned | Echo/chi, Fastify/Hono, Drizzle, AWS Lambda, Pulumi |
| **T3** (AI-guided) | Selectable; scaffolded with the official generator | Django, ASP.NET Core, Laravel, Rails, Rust/Axum, Angular, SvelteKit, Flutter, Kubernetes, Cloud Run, Vercel, … |

## Repository layout

```
cli/                 # npm package cc-ai-stack
  src/               # init, adopt, detect, remove, scaffold, doctor
  assets/            # stack packs, presets, project templates (en/vi)
plugins/cc/          # Claude Code plugin: skills and agents
  evals/             # behaviour evals for skills
plugins/cc-quality/  # optional plugin: security-audit, web-quality
ci/                  # deploy end-to-end test against a fake VPS (A5b)
scripts/             # validate.sh, validate.py, stacks-check.mjs
docs/                # plans and design docs of this repo
```

## Development

```bash
pnpm install && pnpm lint && pnpm test    # CLI
pnpm test:hooks                            # plugin hook tests
python3 -m unittest discover -s scripts   # validator tests
./scripts/validate.sh                      # skill/plugin structure, links, secret scan (needs gitleaks)
claude --plugin-dir plugins/cc             # try the plugin from your working copy
```

Testing strategy (unit → integration → nightly scaffold E2E → skill evals) is described in
[`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md) § 8b.

## Roadmap

- [x] Phase 0 — repo foundation, `cc` plugin with existing `dev-*` skills, `/cc:next`
- [x] Phase 1 — CLI `init`, kickoff skills, T1 stack pack
- [x] Phase 1b — CLI `adopt` / `detect` / `remove`, `/cc:onboard`
- [x] Phase 2 — backlog → GitHub Issues, GitHub templates, safety hooks
- [x] Phase 3 — `/cc:infra`, real VPS deploy pipeline, `cc-quality` plugin, guard rules for data loss, evals for every skill (Sentry wiring and more stacks move to phase 3b)
- [ ] Phase 3b — FastAPI as a tested stack, Sentry wiring (done), first deploy to a real VPS (still open)
- [x] Phase 3c — Expo as a tested stack (released in 0.8.0; no build has run on EAS yet)
- [x] Phase 3d — Vue + Vite and Nuxt as tested stacks (from 0.9.0)
- [ ] Phase 5a — AWS ECS Fargate + Terraform as a tested target (code done; first run on a real AWS account still open)
- [x] Phase 5b — Spring Boot as a tested stack (from 0.12.0)
- [x] Phase 5c — Go with Gin, GORM and goose as a tested stack (from 0.13.0)
- [x] Phase 4a/4b — releases from GitHub Actions, `add`/`update`
- [ ] Phase 6 — npm release `v1.0`, parallel agents

## License

[MIT](LICENSE)
