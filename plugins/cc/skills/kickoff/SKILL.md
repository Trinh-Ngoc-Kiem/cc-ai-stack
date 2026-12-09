---
name: kickoff
description: Take a new project from idea to a first working base - requirements, architecture, infrastructure choice, scaffolding and backlog - resuming wherever it stopped. Use right after "cc-ai-stack init", or when the user says "kick off the project", "start this new project", "set up the project from scratch", "bắt đầu dự án", "khởi động dự án mới", "làm tiếp phần kickoff". Not for approving a PRD or architecture (use discovery or architecture), nor for a feature or bug in an existing codebase (use dev-workflow or dev-bugfix).
---

# Project kickoff

You coordinate; each step is done by its own skill. Read state from files, so this works again after `/clear`.

## Step 0: Read the state

1. `.claude-stack/project.yaml` is the declared stack. If missing, say so and suggest `npx cc-ai-stack@latest init` (in this directory with `--force`); do not invent a manifest.
2. Read only the first lines of `docs/prd.md`, `docs/architecture.md` and `docs/adr/*.md` (skip `0000-template.md`) for the `Status` / `Trạng thái` line.
3. If the manifest says `origin: adopt`, this is an existing codebase: use the `onboard` skill instead. Do not kick off or scaffold it.
4. Note whether application code already exists (for example `package.json`, `apps/`, `src/`).

Reply and write documents in `ai.lang`. Code, comments and commits are in English.

## Step 1: Pick the first unfinished step

| Step | Done when | How |
|---|---|---|
| 1. Requirements | `docs/prd.md` is Approved | `discovery` skill |
| 2. Architecture | ADRs and `docs/architecture.md` are Approved, no `auto` left in the manifest | `architecture` skill |
| 3. Infrastructure | `docs/architecture.md` has an "Infrastructure" section | Written during step 2 from `infra.*` in the manifest |
| 4. Base code | The project installs, and its tests and build pass | `scaffold` skill if it is in the skill list; otherwise see below |
| 5. Backlog | `docs/backlog.md` lists the first tasks and is Approved | `backlog` skill if it is in the skill list; otherwise see below |

Tell the user in two or three lines where the project stands, then run that one step.

**Without a `scaffold` skill:** propose the official generator commands for the declared stack, with versions checked now rather than from memory. Run them only after the user agrees, then verify install, test and build, and replace "Commands" in the project profile of `CLAUDE.md` with what actually ran.

**Without a `backlog` skill:** write `docs/backlog.md` as a short list (task, size S/M/L, dependency), first the thinnest end-to-end slice. If authentication is declared and not built, it is an early task. Ask for approval.

## Gates

- Never mark a document Approved yourself, even when the user approves while you are coordinating. Invoke the skill that owns it (`discovery` for the PRD, `architecture` for ADRs and `docs/architecture.md`), which also does the follow-up work.
- After a step needs approval, stop. Do not start the next step in the same turn as the request for approval.
- No application code before the architecture is Approved.
- One step per session is normal. Suggest `/clear` between steps, since everything is in `docs/`.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
