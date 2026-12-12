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

## Projects with the cc-ai-stack pipeline

If the project has `.github/workflows/deploy.yml` plus `scripts/deploy.sh` (generated for `infra.target: vps-compose`), there is one deploy path and it already includes the backup, the migration and the health check. Do not ssh in and run compose yourself.

- Read `docs/infra.md` first. Check the one-time setup is done: environments, secrets and variables by name (`gh secret list --env <env>`, `gh variable list --env <env>`, plus `gh variable list` for repository variables such as the browser Sentry DSN), and that `prod` has required reviewers (`gh api repos/{owner}/{repo}/environments/prod`). Report anything missing and stop; do not create secrets.
- This pipeline's environments are `dev` (push to `main`) and `prod` (a `v*` tag), not the branch defaults above.
- Deploy through the workflow: after the gate, `gh workflow run deploy.yml -f environment=<env>` (add `-f ref=<ref>`), then follow the run with `gh run watch`. A `prod` run waits for a human reviewer on GitHub; tell the user and do not try to approve it.
- Step 2 (backup) is done by `scripts/deploy.sh` before the migration; check the run log says `backup:` and read the dump size, not the data. Step 4 checks and the gates stay as above.
- Rollback is `bash scripts/rollback.sh` on the server (image only, never the database). It needs its own gate. Restoring a dump is a separate gate with the exact `pg_restore` command and impact stated.

## Projects deployed to AWS (`aws-ecs`)

With `scripts/aws-deploy.sh` and `infra/terraform` (generated for `infra.target: aws-ecs`), read `references/aws-ecs.md` before anything else. In short: releases go through the deploy workflow, `terraform apply` is a separate gate (plan first, the user holds the credentials), and you never run `terraform destroy`, `apply -auto-approve` or `aws rds delete-*`.

## Mobile app (Expo, EAS)

A store release cannot be rolled back and installed apps keep the old code, so deploy the API first and keep it compatible. Each step below is its own gate:

1. Check by name, never by value: `EXPO_TOKEN` (`gh secret list --env mobile-preview` and `mobile-prod`), no repository-level `EXPO_TOKEN` (`gh secret list`), both environments limited to the main branch and required reviewers on `mobile-prod` (`gh api repos/{owner}/{repo}/environments/<name>`), API address in `apps/mobile/eas.json`, bundle id, and that the user already ran the first build from their machine. Report what is missing and stop.
2. `gh workflow run mobile-release.yml -f profile=preview`; the user installs it and tests on a device.
3. Only after they confirm, `-f profile=production`. A human approves it on GitHub.
4. The user submits to the stores. Never run `eas submit`, and never ask for or accept Apple or Google credentials or `EXPO_TOKEN` in the chat.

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
