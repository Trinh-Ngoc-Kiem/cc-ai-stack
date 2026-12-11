# cc-ai-stack

**Skills, workflows and sub-agents for running software projects with AI coding agents**, primarily
[Claude Code](https://claude.com/claude-code). It guides each task through analysis, planning, tests,
implementation, review and deployment, with human approval at the decisions that matter.

> **Status: pre-alpha.** `init` writes the configuration; `scaffold` generates the application code for
> the recommended stacks: NestJS or FastAPI + Next.js, React + Vite, Nuxt or Vue + Vite, PostgreSQL with Prisma or SQLAlchemy, a pnpm monorepo,
> Docker Compose and GitHub Actions, optionally with an Expo (React Native) app.

## Set up a project

Requires Node.js 20.12 or later and Git.

```bash
npx cc-ai-stack@latest init my-app                              # answer questions
npx cc-ai-stack@latest init my-app --preset nest-next-pg --yes  # no questions
cd my-app && npx cc-ai-stack@latest scaffold                    # generate the code (--dry-run to preview)
npx cc-ai-stack@latest doctor                                   # check the tools you need
```

`npm create cc-ai-stack@next my-app` does the same as `init`; options go after `--`. It is on the `next`
tag until 0.10.0 is released.

| Option | Effect |
|---|---|
| `--preset <name>` | `nest-next-pg`, `nest-react-pg`, `nest-nuxt-pg`, `nest-vue-pg`, `fastapi-next-pg` or `nest-next-expo-pg` (adds `apps/mobile`) |
| `--config <file>` | Use an existing `project.yaml` |
| `--yes` | Do not ask anything |
| `--force` | Add missing files to a non-empty directory; nothing is overwritten |
| `--lang <en\|vi>` | Language of the questions and documents (default: from the locale) |

`init` creates `.claude-stack/project.yaml`, `CLAUDE.md` (plus `AGENTS.md` for other agents),
`.claude/`, `docs/` templates, `.gitignore`, `.editorconfig` and a first commit.

`scaffold` needs Node.js 22.22.3+, 24.15+ or 26+, and network access.

## Add it to an existing project

Requires a git repository with a clean working tree.

```bash
npx cc-ai-stack@latest detect               # show the detected stack, write nothing
npx cc-ai-stack@latest adopt --dry-run      # preview the changes
npx cc-ai-stack@latest adopt                # commit them on chore/adopt-cc-ai-stack, nothing is pushed
npx cc-ai-stack@latest remove               # undo; anything you edited is kept unless you confirm
```

| Option | Effect |
|---|---|
| `--level <0\|1\|2>` | 0: rules block and plugin; 1 (default): also manifest and document templates; 2: also onboarding |
| `--yes` | Do not ask; unsure choices are left as `auto` |
| `--no-branch` | Write on the current branch without committing |

Your files are only extended with a marked block or new JSON entries, never overwritten.

## Keep it up to date, or add a part later

```bash
npx cc-ai-stack@latest update --dry-run     # newer versions of the files this tool manages
npx cc-ai-stack@latest add                  # list the modules
npx cc-ai-stack@latest add sentry           # or: add mobile expo | add agent codex | add dependency-bot renovate
```

Both need a clean git working tree, work on their own branch, merge your edits and commit nothing. Where your edit
and the new version overlap, conflict markers are left and the exit code is `2`. A file that cannot be merged is left
as it is, and the new version is put in `.claude-stack/pending/` for you to merge. `add sentry` and `add mobile expo`
need a project built by `scaffold`. Add `--yes` to skip the question.

## Install the plugin

Requires Claude Code and Git. Inside Claude Code:

```
/plugin marketplace add kiemtn-98/cc-ai-stack
/plugin install cc@cc-ai-stack
```

Or from your terminal:

```bash
claude plugin marketplace add kiemtn-98/cc-ai-stack
claude plugin install cc@cc-ai-stack
```

Projects created by `init` already declare the plugin; Claude Code asks you to trust it on first use.

## Usage

Call a skill by name, or just describe what you want in English or Vietnamese.

| Command | What it does |
|---|---|
| `/cc:kickoff` | Takes a new project from idea to a first working base, resuming where it stopped |
| `/cc:onboard` | Describes an existing project, takes a test baseline and reports gaps, without changing code |
| `/cc:discovery` | Turns an idea into `docs/prd.md` for your approval |
| `/cc:architecture` | Records decisions as ADRs with C4 diagrams |
| `/cc:scaffold` | Generates the base code and proves it installs, tests and builds |
| `/cc:next` | Reads the project state and tells you what to do next |
| `/cc:dev-project-setup` | Records the project's stack, test commands and environments in `CLAUDE.md` |
| `/cc:dev-workflow` | Sizes a task (S/M/L) and routes it through the right steps |
| `/cc:dev-test-matrix` | Builds a test case matrix and lists unclear requirements for your approval |
| `/cc:dev-implement` | Writes tests first, implements until green, explores in the browser |
| `/cc:dev-review` | Independent read-only review by a sub-agent |
| `/cc:dev-bugfix` | Reproduces with a failing test, fixes, records the missed case |
| `/cc:dev-deploy` | Safe deployment with a confirmation gate at every step |
| `/cc:dev-token-efficiency` | Keeps context and cost low in long sessions |

## Examples

### Add a feature

```
/cc:dev-workflow Add "forgot password" by email
```

1. The task is sized and you get a test case matrix plus open questions.
2. You approve, and a plan is saved to `docs/plan-forgot-password.md`.
3. Run `/clear`, switch to the suggested model, then:

```
/cc:dev-implement docs/plan-forgot-password.md
```

4. Check the result before opening a pull request:

```
/cc:dev-review
```

### Fix a bug

```
The save button does nothing on the profile page, please fix it
```

A failing test reproduces the bug first, then the root cause is fixed.

### Pick up where you left off

```
/cc:next
```

```
── Next step ──────────────────────────────────
✔ Done:     Plan approved → docs/plan-forgot-password.md
→ Next:     Implement the plan
  Model:    /model sonnet
  Session:  /clear
  Command:  /cc:dev-implement docs/plan-forgot-password.md
───────────────────────────────────────────────
```

## Roadmap

The following are planned and **not available yet**:

- Project-level skills: infrastructure, backlog

## Links

- [Source code and full documentation](https://github.com/kiemtn-98/cc-ai-stack)
- [Hướng dẫn tiếng Việt](https://github.com/kiemtn-98/cc-ai-stack/blob/main/README.vi.md)
- [Report an issue](https://github.com/kiemtn-98/cc-ai-stack/issues)

## License

MIT
