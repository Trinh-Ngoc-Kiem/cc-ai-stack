---
name: dev-test-matrix
description: Turn a task into a test case matrix plus a list of ambiguous requirements, for the user to approve before planning or coding. Use before planning a feature, change request or customer feedback, and when the user asks "what should we test", "test matrix", "any missing cases", "cần test những gì", "liệt kê case", "có bỏ sót case nào không", "cover hết case", even if they only say "lên plan cho REQ này".
---

# Test case matrix

Many bugs are really unclear requirements or cases nobody thought of. Settling the list before coding is far cheaper than finding out after deploy. The user knows the business better than the model, so they must approve it.

## How

1. Read the original requirement, related code, existing tests and `.claude/test-checklist.md` if present.
2. Find other places sharing the code to be changed, to know the regression risk.
3. Look at the shape of real data when possible and allowed, aggregate figures only. Real data usually differs from imagined data.
4. Walk the angles below. Drop irrelevant ones; do not pad the count.

| Angle | Prompting questions |
|---|---|
| Main flow | What happens when the user does it right? |
| Boundaries | Empty, 0, maximum, one over, special characters, unicode, very long names |
| Errors | Bad input, missing field, API 4xx/5xx, timeout, partial failure in a batch |
| Permissions | Logged out, wrong role, someone else's resource, calling the API directly |
| State | Repeated action, double click, acting while processing, invalid transition |
| Data loss | Leaving the page, closing the tab, reload, saving mid-way, accidental delete |
| Data and concurrency | Two editors, stale data, pagination, NULL values |
| Regression | What else shares this code and could break? |
| Environment differences | How does production differ: storage, proxy, env variables, real data |

## Output

Size M goes inside the plan. Size L goes to `docs/test-matrix-<short-name>.md`. Write it in the user's language.

```markdown
## Test case matrix

| ID | Description | Condition | Expected result | Level | Priority |
|---|---|---|---|---|---|
| TC-01 | ... | ... | ... | unit / integration / e2e / manual | P0 / P1 / P2 |

## Ambiguous requirements
1. ... (my proposal: ...)

## Out of scope
- ...

## Cannot be automated
- TC-xx: reason, who checks it and how.
```

## Choosing the level

Pick the lowest level that still catches the bug. Pure logic: unit. API, permissions and data: integration with a real test database, because mocks often hide the very bug you want. E2E only for main flows and browser interaction. State what cannot be automated instead of hiding it.

## Priority

P0: failure loses data, leaks data or breaks the main flow. P1: secondary flow or has a workaround. P2: rare. If the list is too long for the task, keep P0 and P1 and say what was dropped.

Offer proposals rather than open questions. Stop here for the user's approval before writing the plan.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
