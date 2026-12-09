# `docs/backlog.md` format

The CLI reads this file, so keep the structure exactly. Headings, prose and task titles use the project language (`ai.lang`). Column names, `Epic`, `B-xxx`, types and states stay as shown.

```markdown
# Backlog

- **Status:** Draft
- **Tracker:** github-issues (owner/name)
- **Format:** 1

## Milestones
| ID | Name | Goal |
|---|---|---|
| M1 | MVP | Register and manage items end to end on dev |

## Epic E1 — Authentication
| ID | Title | Type | Size | Milestone | Depends on | Issue | State | Risk |
|---|---|---|---|---|---|---|---|---|
| B-001 | Register and log in with email | feature | M | M1 | — | | todo | passwords |
| B-002 | Reset a forgotten password | feature | S | M1 | B-001 | | todo | — |

### B-001 — Register and log in with email
Acceptance criteria:
- [ ] Given a new email, when the user registers, then an account exists and a session starts
- [ ] Given a wrong password, when the user logs in, then access is refused without saying which part was wrong

Notes: hash with the library chosen in the ADR.
```

## Rules

- **Status line:** `Draft`, `Approved` or `Synced <YYYY-MM-DD>`. Vietnamese: `**Trạng thái:** Nháp`, `Đã duyệt`, `Đã đồng bộ <date>`. Only `Draft` is written by this skill (also when it adds rows to a synced backlog; `sync --apply` refuses a `Synced` backlog that has new rows); `Approved` after the user's approval; `Synced` by the CLI.
- **Tracker:** `github-issues (owner/name)`, taken from the manifest and the git remote. Leave out `(owner/name)` if unknown.
- **ID:** `B-` and at least three digits, unique, never reused, even for dropped tasks. Add new rows at the end of the matching epic table, or in a new epic.
- **Type:** `feature`, `chore` or `bug`. **Size:** `S`, `M` or `L`. **State:** `todo`, `doing`, `done` or `dropped`.
- **Milestone:** an ID from the Milestones table, or `—`. **Depends on:** task IDs separated by commas, or `—`.
- **Issue:** leave empty. The CLI writes `#<number>` after creating the issue. Never edit it by hand except to link an issue that already exists.
- **Risk:** optional column. A short reason (`payments`, `migration`, `personal data`) or `—`.
- **`### B-xxx` section:** the issue body. Acceptance criteria as a checklist, then notes. Every task needs at least one verifiable criterion.
- Each epic needs a title with letters or digits; it becomes the label `epic:<slug>`.
- Table cells cannot contain `|`; write `\|` if you must.
