---
name: dev-implement
description: Implement an approved plan test-first until green, then explore in the browser and turn found bugs into tests kept in the repo. Use when the user says "start implementing", "implement the plan", "code it", "bắt đầu triển khai", "làm theo plan", "code đi", or when resuming a plan in docs/. It sets the rules that protect tests and when to stop if stuck.
---

# Implement from the plan

Read the plan, the case matrix and the "Project profile" first. Run this only when the user has asked for implementation. If on the main branch, create a new branch from the target branch.

## Loop

1. **Write tests first for automatable cases.** Put the ID in the test name, e.g. `[TC-07] user cannot view another user's order`. Run them and see them fail for the right reason. A test that passes at once usually checks nothing.
2. **Implement in small steps**, each with a clear checkpoint; run related tests before moving on.
3. **Run typecheck, lint and tests of the affected part** with the project's compact commands (see the profile), not the whole suite after every edit. Run everything once before reporting done. Read only the failing output. If you suspect a pre-existing failure, verify it on a clean target branch before concluding.

## Keep tests honest

- Do not change the assertions of an agreed test, delete or skip it to get green without asking the user. If the test is wrong, explain why.
- Do not mock the very thing under test.
- Do not conclude from the code merely looking right.

## When to stop and report

Stop, summarise the problem and propose a direction when:

- Three fix attempts still fail. Suggest going back to opus to revisit the plan if on another model.
- The plan is wrong or missing a design decision. Update the plan instead of deciding silently.
- A large dependency, migration or API change outside the plan is needed.
- A serious out-of-scope issue appears, e.g. a security hole. Report at once; do not widen scope yourself.

## Environment safety

- Follow the profile's isolation and test database notes. Use a separate database, API and port for tests. Never write to a database with real data.
- Before starting a dev server, check ports and running processes. Do not start a second server sharing the user's build directory.
- Install packages with the package manager in the profile.
- Use fake data with a recognisable prefix, clean it up and verify the cleanup.
- No real accounts. Never print secrets.

## Exploratory browser testing

After automated tests pass, use Claude in Chrome and Playwright MCP to walk the matrix flows, try unexpected actions, check the console and API requests. Use a new tab; do not touch the user's tabs.

MCP browser actions are the most context-hungry. Return small objects (counts, names, states) instead of the DOM tree or screenshots; screenshot only to judge the layout. Delegate long exploration to a subagent.

MCP runs vanish afterwards, so:

- Bug found: write a reproducing test in the repo before fixing (see `dev-bugfix`).
- P0/P1 browser-checkable flows: turn into e2e files if the project has an e2e framework. If not, list it as a proposal; do not build a new framework outside the plan.

## Report

Update the plan, then report: work done; test count and pass rate; coverage and what it measures; status of each case ID (passed / failed / untested); results per tool; **what is untested**; operational notes. Size M/L or high risk goes to `dev-review` before the PR.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
