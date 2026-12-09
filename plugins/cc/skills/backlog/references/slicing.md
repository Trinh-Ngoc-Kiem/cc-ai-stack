# Cutting the work into tasks

## Order

1. **Thinnest end-to-end slice first.** One user action that goes through UI, API and database and can be shown working on dev. Not "all models", then "all endpoints".
2. Declared in the manifest but not built yet, such as `auth`, is an early task, not a late one.
3. Infrastructure, CI and tooling gaps are `chore` tasks, placed before the work that needs them.
4. Group tasks into epics by user-facing capability. Milestones are release points (MVP, beta), not time boxes.

## Size

| Size | Meaning |
|---|---|
| S | A few hours, one module |
| M | About a day, several files or one flow |
| L | Several days or several modules. Split it, or write why it cannot be split |

## Each task

- One goal in the title, in the user's words. Start with a verb.
- At least one acceptance criterion that a test can check: given / when / then, with the data and the expected result.
- `Depends on` only for real blockers, not for preferred order.
- A `Risk` note when it touches permissions, payments, migrations, data deletion or personal data.

## From an adoption report

Each high-priority gap becomes a task: the gap is the goal, the evidence is a note, the proposed task and size come from the report. Do not add feature work that the report does not mention, and do not change application code.

## When adding to an existing backlog

Continue the numbering after the highest ID, including dropped tasks. Leave every existing row exactly as it is, including `Issue` and `State`, and set the status back to Draft so the new rows get approved. If a task should disappear, set its state to `dropped` instead of deleting the row.
