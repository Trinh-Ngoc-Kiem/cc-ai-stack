---
name: backlog
description: Break an approved PRD and architecture, or an approved adoption report, into docs/backlog.md (epics, tasks, sizes S/M/L, acceptance criteria), wait for approval, then create GitHub issues with `cc-ai-stack backlog sync`. Use after scaffold, after the adoption report is approved, or when the user asks for a backlog, "chia task", "lên backlog", "tạo issue từ backlog", "thêm task vào backlog". Not for one task or bug in an existing codebase (use dev-workflow or dev-bugfix).
---

# Backlog

Turn requirements into small, testable tasks the team can pick up one by one. Write the file first, get approval, only then touch GitHub.

Read `.claude-stack/project.yaml` (`ai.lang`, `workflow.tasks`) and write `docs/backlog.md` in `ai.lang`. Task titles follow the language; branch names, commits and PRs stay English.

## Step 1: Check the input

| Context | Read | Needed |
|---|---|---|
| New project | `docs/prd.md`, `docs/architecture.md`, `docs/adr/*` | PRD and architecture Approved. If not, stop and point to `discovery` or `architecture` |
| Adopted project | `docs/adoption-report.md` | Report Approved. Each high-priority gap becomes a task |
| Backlog exists | `docs/backlog.md` | The user wants more work added: **only add rows**. Never renumber, never delete a row that has an issue, never reuse an ID. Set the status back to `Draft` (vi `Nháp`), since new rows need their own approval |

If the request is one task or a bug, this is the wrong skill: use `dev-workflow` or `dev-bugfix`.

## Step 2: Write `docs/backlog.md`

Read `references/format.md` (exact format, the CLI parses it) and `references/slicing.md` (how to cut tasks). Status is `Draft`. Do not create issues, branches or code.

## Step 3: Approval gate

Summarise in a few lines: epics, number of tasks per size, the first slice, and anything left out on purpose. Ask the user to review the file and stop. Do not sync in the same turn.

After an explicit approval in a later message, set the status to `Approved` (vi `Đã duyệt`). Apply corrections first if they ask for any.

## Step 4: Sync to GitHub (only if `workflow.tasks` is `github-issues`)

1. Dry run, which creates nothing: `npx -y cc-ai-stack@^0.5 backlog sync`.
2. Show the user what it would create (labels, milestones, issues) and **ask for confirmation**. Creating issues is visible to others and cannot be fully undone.
3. After a clear yes: `npx -y cc-ai-stack@^0.5 backlog sync --apply`. It writes each issue number into the `Issue` column and sets the status to `Synced <date>`. Running it again creates nothing.
4. If it reports a format error, fix that line in `docs/backlog.md` and run the dry run again. If `gh` is missing or not logged in, ask the user to run `gh auth login` in a separate terminal; never ask for a token in the chat.

Other trackers (GitLab, Jira, Linear, ClickUp, Notion) are not synced yet: the backlog stays in `docs/backlog.md`. Tell the user and suggest copying the tasks by hand.

## Rules

- Never mark `Approved` yourself, never run `--apply` before the user confirms the dry run.
- Never edit application code while writing the backlog.
- A task touching permissions, payments, migrations, data deletion or personal data gets a `Risk` note; `dev-workflow` then treats it as size M or larger.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`: after the draft, approving the backlog; after sync, `/cc:dev-workflow #<number of the first task>`.
