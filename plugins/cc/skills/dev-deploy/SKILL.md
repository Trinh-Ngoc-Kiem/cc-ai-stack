---
name: dev-deploy
description: Safe deployment across environments (default dev then production, optionally staging) with read-only survey, backup, a confirmation gate per step, per-environment post-deploy checks, fake data with cleanup and rollback. Use whenever the user says deploy, release, go to production or staging, update the server, run a migration on the server, "lên production", "cập nhật server", "chạy migration trên server", even if it looks as simple as "just restart compose". It grants no permission to operate servers.
---

# Safe deploy

Mistakes in production are harder to undo than any other step. This skill is not permission: only the user grants it, and **approval at one gate does not carry to the next**, unless they explicitly combine steps.

## Principles

- Every command that changes a server passes a gate: state the command, impact and downtime, wait for OK.
- Never print passwords, secrets or keys. Show only variable names, or whether they are set. The `cc` guard hook asks before a command touches `.env*`, also over `ssh`; say beforehand why and which variable names you need.
- Never run data-destroying commands on your own: removing volumes, `down -v`, migration downgrade, dropping tables, `push --force`. If unavoidable, present it separately and wait for clear confirmation.
- Do not push straight to the production branch. Follow the project's merge process.
- Anything unexpected means **stop and report**, not self-repair: unknown revision, unknown volume, row counts dropping, unexpected restarts.

## Environments

Default two: **dev** (branch `develop`) and **production** (branch `main`); a project may add **staging** or differ. Read the "Project profile" in its `CLAUDE.md` for environments, deploy method, test accounts and check level. If missing, use the default and say so.

Deploy the same commit to dev, (staging), then production. A failure stops the promotion.

## Step 1: Survey (read-only)

Write the deploy plan in `docs/` next to the task plan: what Claude does, what the user does, and the gates.

- Difference between running and incoming code: migrations, env variables, dependencies, proxy config.
- How the server is actually set up: project name, volumes, ports, code location. Do not trust the docs blindly.
- **Does any CI workflow auto-deploy on merge?** Does it target the right resources?
- Does a migration run on startup?
- Resources: disk, RAM, enough memory to build.
- Baseline row counts of main tables.
- Side effects of each command, e.g. a one-off command restarting dependent services.

Without staging, state the risk and propose an option rather than skipping silently. With staging, deploy and smoke test there first.

## Step 2: Backup

A separate gate. Back up database and config right before deploying, check the backup is readable, keep a copy off the server when possible. Do not copy secret-bearing files elsewhere unless asked.

## Step 3: Deploy gate by gate

Usual order: change config, fast-forward the code, build (old version still running), migrate, switch services, update proxy. For each gate: state the command, run, verify, report, then ask for the next. Say when a migration is additive; one that changes or deletes data needs its own assessment.

Editing server config: back up the file, edit, validate syntax, reload only if valid, restore on error.

## Step 4: Post-deploy checks

Read `references/verification.md` before this step.

| | dev (and staging) | production |
|---|---|---|
| Core: commit, config, health, logs, migration, row counts, smoke via the real domain | Yes | Yes |
| Real data shape, read-only | If data exists | Yes |
| E2E specs with fake data, self-cleaning | Yes | Not by default |
| Manual fake data writes | When needed | Only with per-time user approval |

Define rollback criteria and an observation window before deploying. Without good signals, do not report "done".

## Rollback

Prepare it **before** deploying: which image or commit, which command, which backup, whether the migration is reversible. On failure, report and propose rollback, then wait for confirmation unless pre-authorised.

## Step 5: Clean up and record

Remove temporary files, tokens, keys and test users on the server or database, revoke test tokens, confirm no prefixed fake data remains.

Record in the plan: deployed commit, result per gate and environment, row counts before and after, anomalies, leftovers, untested parts, what the user must do next.

## Longer term

Suggest when fitting: CI/CD deploy so the agent holds no production key, a staging environment, fast rollback. A separate deploy user helps, but membership of the `docker` group is nearly root, so do not treat it as a real boundary.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
