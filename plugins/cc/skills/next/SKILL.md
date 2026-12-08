---
name: next
description: Tell the user what to do now - read the project state (docs headers, git branch, PR) and print the "Next step" block with model, /clear advice, command and files to re-read. Use when the user asks "what now", "what's next", "where were we", "giờ làm gì", "bước tiếp theo là gì", "đang làm tới đâu", typically right after /clear or at the start of a session.
---

# What now?

Read-only. Do not edit files, run tests or start the next step yourself.

## How

1. List `docs/` and read only the header (about the first 10 lines) of `plan-*.md`, `prd.md`, `test-matrix-*.md`, `adoption-report.md` and `adr/*.md` for their `Status` / `Trạng thái` line.
2. `git status -sb`, `git log --oneline -5`; if `gh` is logged in, `gh pr status`.
3. Match the state against `references/transitions.md`.
4. Print the block. If several tasks are open, show the most recently updated one and list the others in one line each. If the state is ambiguous, say what is unclear and ask one question instead of guessing.

## Wrap up

The block itself is the whole answer.
