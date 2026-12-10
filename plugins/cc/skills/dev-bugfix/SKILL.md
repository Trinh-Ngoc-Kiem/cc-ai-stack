---
name: dev-bugfix
description: Fix a bug by writing a failing reproducing test, finding the root cause, fixing it, then recording the missed case type in the project's checklist so it does not recur. Use for bug reports, customer errors, failing tests, or bugs found in testing or production, even if the user only says "it's broken", "not working", "bị lỗi", "không hoạt động", "bị tràn", "fix giúp".
---

# Fix a bug

Every bug tells you about a kind of failure the process did not catch. A fix without a test can regress.

## Steps

1. **Reproduce and find the root cause.** Use real data and evidence; read git history to see where it came from. Separate what is confirmed from what is guessed. It may be a regression from an earlier change.
   **No reproduction, no fix:** for an intermittent or production-only report with no failing input, a plausible cause is only a hypothesis. Do not change application code. Show the hypothesis (a test that demonstrates it is fine), say what is unconfirmed and ask for the real data.
2. **Write the reproducing test** and see it fail for the right reason. If it cannot be automated (e.g. pure CSS), say so and record the manual check.
3. **Fix the root cause**, not the symptom, with the smallest sufficient diff.
4. **Rerun** the new test, related tests and typecheck. Check in the real app if behaviour is involved. Look for the same bug elsewhere and report it; do not fix outside scope on your own.
5. **Learn:** answer "why did the matrix and tests miss this?". If it is a recurring kind, add one line to the project's `.claude/test-checklist.md` (propose it to the user first if the file does not exist).

```markdown
- A filter based on the shape of a value can catch valid data. Try real data of every kind. (bug YYYY-MM-DD)
```

Write a general rule, not a story about one fix. Keep the file short and merge duplicates. `dev-test-matrix` reads it for later tasks.

## When stuck

Three attempts without success: stop, summarise what was tried, known and unknown, and propose. Never loosen a test to pass.

Production bug: report the situation and recovery options first. No production action without confirmation.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
