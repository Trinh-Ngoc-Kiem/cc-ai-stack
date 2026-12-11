---
name: dev-project-setup
description: Survey a project to create its "Project profile" (stack, test commands, package manager, test environment, deploy method) and propose automated tests, CI and hooks suited to it. Use in a repo whose CLAUDE.md has no project profile, before the first test run or package install, or when the user says "set up the workflow for this project", "add CI", "add tests", "add Playwright", "onboard this repo", "setup quy trình cho project này", "thêm test tự động", or when the stack has changed.
---

# Set up the project profile

The `dev-*` skills hard-code no tools; this profile tells them what the project uses. Record verified facts, not stack habits: a repo may have several lockfiles, a local package manager differing from Docker's, or test commands needing special variables. If `.claude-stack/project.yaml` exists, read it first as the declared stack, then verify it.

## Step 1: Survey (read-only)

| Item | Where to look |
|---|---|
| Language, framework | Manifests, Dockerfile, folder structure |
| **Actual** package manager | Lockfiles, how `node_modules` or the virtualenv was built, Dockerfile, CI. Local and production may differ |
| Existing tests | Test folders, config, fixtures, test database |
| CI and hooks | `.github/workflows`, GitLab CI, husky, `.claude/settings*.json`. What runs automatically on merge? |
| Login | How tests get past auth without real accounts |
| Running setup | Running dev servers, whether the local database holds real data, differences from production (storage, proxy, env variables) |
| Environments and deploy | Which exist (default dev ← `develop`, production ← `main`, maybe staging), how each deploys, test accounts. Write "unknown" if unclear |
| MCP and registry | Is `.mcp.json` version-pinned (`@latest` runs new code every start)? Is the package registry `https`? (`npm config get registry`; read-only, no tokens) |

Try the test and typecheck commands if safe. Check the test database config first, because tests may write or delete data. Record commands that actually ran, not ones copied from docs.

## Step 2: Write the profile

Show the user a draft, then add it to the project's `CLAUDE.md` in the project's language. Keep it under about 20 short lines since it loads every session. Long procedures go into a repo script referenced by name.

**Compact test script.** If testing takes several steps (containers, temp database, variables) or prints a lot, propose a script in `scripts/` that: sets up and tears down with `trap` and never touches a real database; prints one verdict line by default, and on failure only the failing part with a short traceback; forwards arguments (e.g. `-k`), with `VERBOSE=1` and `COVERAGE=1`. For JavaScript, name compact commands in `package.json` (`test:agent`, `typecheck`). Flags per stack are in `references/stacks.md`.

```markdown
## Project profile (updated YYYY-MM-DD)
- **Stack:** ...
- **Install:** local uses ..., Docker uses ... Lockfile to update: ...
- **Commands:** typecheck `...` | unit `...` | integration `...` | e2e `...` | coverage `...`
- **Test DB:** ... (not database ... because ...)
- **Test login:** ...
- **Isolation:** ... (ports, build directory, what must not run in parallel)
- **Environments:** dev ← `develop` (...) | production ← `main` (...) | staging: yes/no
- **Post-deploy checks:** dev: ... | production: read-only (...); fake writes only when approved, prefix `...`
- **Test accounts and cleanup:** which account per environment; how fake data is hard-deleted; what cannot be (soft delete, stored files)
- **CI:** ... | **Deploy:** ...
- **Differences from production:** ...
- **Unverified:** ...
```

Keep existing rules in `CLAUDE.md` and report conflicts. Follow the repo's rules about committing this file.

## Step 3: Propose what is missing

List in this order with effort and impact. **Do it only with the user's agreement**, because it changes the whole project.

1. Missing test levels: unit, integration with a real test database, e2e kept in the repo.
2. CI on PRs running typecheck, lint and all tests, as a required check.
3. Claude Code hooks in the project's `.claude/settings.json` running typecheck or related tests.
4. A coverage threshold for new code, if there are enough tests.
5. Types generated from the API contract, mutation testing for critical modules, only if worth it.
6. Read-only e2e specs tagged smoke for deployed environments, with a latch listing writable environments (never production). See `../dev-deploy/references/verification.md`.

For tool choices read `references/stacks.md`. For other stacks, pick the ecosystem's standard tool and check current docs.

In a project with `.claude-stack/managed.json`, propose Sentry, an Expo app or Renovate/Dependabot as `npx cc-ai-stack@latest add <module>` (see `dev-workflow`), not as hand-written setup.

## When adding tools

- Install with the package manager that manages that directory; another may break the dependency tree.
- If another manager's lockfile must be updated, generate it in a temp directory and copy only the lockfile back.
- Choose versions for the build environment's runtime, not the local machine.
- Verify the real build, e.g. `--frozen-lockfile` on the exact runtime version, after **every** added package: a later one can pull a dependency needing a newer runtime.
- Never add project-specific commands to global hooks.
- MCP and third-party tools run code with the user's rights: pin versions and add only with evidence of need (see `dev-token-efficiency`). If the registry is plain `http`, tell the user; do not change their personal config.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
