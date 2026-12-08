# cc-ai-stack

**Skills, workflows and sub-agents for running software projects with AI coding agents**, primarily
[Claude Code](https://claude.com/claude-code). It guides each task through analysis, planning, tests,
implementation, review and deployment, with human approval at the decisions that matter.

> **Status: pre-alpha.** `init` **only writes configuration** (project manifest, agent rules, doc
> templates, git). It does not generate application code yet: scaffolding arrives in `0.2.0`.

## Set up a project

Requires Node.js 20.12 or later and Git.

```bash
npx cc-ai-stack@latest init my-app                              # answer questions
npx cc-ai-stack@latest init my-app --preset nest-next-pg --yes  # no questions
npx cc-ai-stack@latest doctor                                   # check the tools you need
```

| Option | Effect |
|---|---|
| `--preset <name>` | `nest-next-pg` or `nest-react-pg` |
| `--config <file>` | Use an existing `project.yaml` |
| `--yes` | Do not ask anything |
| `--force` | Add missing files to a non-empty directory; nothing is overwritten |
| `--lang <en\|vi>` | Language of the questions and documents (default: from the locale) |

`init` creates `.claude-stack/project.yaml`, `CLAUDE.md` (plus `AGENTS.md` for other agents),
`.claude/`, `docs/` templates, `.gitignore`, `.editorconfig` and a first commit.

## Install the plugin

Requires Claude Code and Git. Inside Claude Code:

```
/plugin marketplace add Trinh-Ngoc-Kiem/cc-ai-stack
/plugin install cc@cc-ai-stack
```

Or from your terminal:

```bash
claude plugin marketplace add Trinh-Ngoc-Kiem/cc-ai-stack
claude plugin install cc@cc-ai-stack
```

Projects created by `init` already declare the plugin; Claude Code asks you to trust it on first use.

## Usage

Call a skill by name, or just describe what you want in English or Vietnamese.

| Command | What it does |
|---|---|
| `/cc:kickoff` | Takes a new project from idea to a first working base, resuming where it stopped |
| `/cc:discovery` | Turns an idea into `docs/prd.md` for your approval |
| `/cc:architecture` | Records decisions as ADRs with C4 diagrams |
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

- `cc-ai-stack scaffold`: generate the application code for the recommended stacks
- `npx cc-ai-stack adopt`: add the workflow to an existing repository without touching application code
- Project-level skills: infrastructure, scaffolding, backlog

## Links

- [Source code and full documentation](https://github.com/Trinh-Ngoc-Kiem/cc-ai-stack)
- [Hướng dẫn tiếng Việt](https://github.com/Trinh-Ngoc-Kiem/cc-ai-stack/blob/main/README.vi.md)
- [Report an issue](https://github.com/Trinh-Ngoc-Kiem/cc-ai-stack/issues)

## License

MIT
