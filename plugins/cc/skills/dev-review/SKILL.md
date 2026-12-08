---
name: dev-review
description: Independent review by a clean-context subagent comparing the case matrix, plan and git diff to find untested cases, fake tests, untested code paths and regression risk. Use after implementing a size M/L task or one touching permissions, data or migrations, and when the user says "independent review", "check before the PR", "did we miss anything", "review độc lập", "kiểm tra lại trước khi tạo PR", "có bỏ sót gì không", "test có đáng tin không". Unlike a plain code review it also checks coverage against the requirements.
---

# Independent review

The author tends to believe their code is right. A reviewer who did not see it being written is more objective.

## How to run

Call the `cc:independent-reviewer` subagent. If unavailable, use `general-purpose` with the same instructions and model opus.

Pass only the plan path, matrix and diff range, e.g. `develop...HEAD`. No explanations or reasoning from the author, which would destroy independence.

```text
Review the change `<target-branch>...HEAD`. Plan: <path>. Case matrix: <path or section>.
Do not edit files. Report in the format from your instructions, at most 40 lines, in <user's language>.
```

For size S, or to save cost: reread the diff yourself against the report sections, or use `/code-review` if available. Say clearly that there was no independent review.

## After the report

1. Verify every finding in the code. The reviewer can be wrong too.
2. In-scope bugs: fix following `dev-bugfix`.
3. Out-of-scope, security or decision items: tell the user; do not widen scope.
4. Report what was fixed, what was rejected and why, and what remains.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
