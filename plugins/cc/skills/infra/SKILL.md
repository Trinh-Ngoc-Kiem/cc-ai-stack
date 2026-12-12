---
name: infra
description: Design the operations side of a project from an approved architecture and record it as docs/infra.md - environments, topology, secrets, deploy pipeline, backup and restore, observability, cost - then fill the project part of docs/runbook.md. Use after the architecture is approved and before scaffolding, when the user approves or corrects docs/infra.md, or says "thiết kế hạ tầng", "lên môi trường dev/prod", "chuẩn bị deploy", "infra plan", "where will this run". Not for running a deploy (use dev-deploy) nor for application design (use architecture).
---

# Infrastructure and operations

## Step 1: Check the inputs

Read `.claude-stack/project.yaml`, `docs/prd.md` (non-functional requirements: load, uptime, personal data), `docs/architecture.md` and the ADRs. If `docs/architecture.md` is not Approved (`Đã duyệt`), say so, point to `architecture`, and **stop**; write nothing.

An approved `docs/infra.md` stays. A changed decision is edited in the file with a new date and sent for approval again.

## Step 2: Resolve `infra.target: auto`

If `infra.target` is `auto`, get 2-3 options with monthly cost from the `architect` agent (without subagents, compare yourself), ask with `AskUserQuestion` (recommended first), and record the choice as an ADR in `docs/adr/`, status `Proposed`. Do not edit the manifest until approval (Step 5). Never pick a target silently.

## Step 3: Write `docs/infra.md`

In `ai.lang`, from `references/infra-template.md` (vi: `references/infra-template.vi.md`), status `Proposed` (vi `Đề xuất`). Names of variables and secrets only, never values. Costs are estimates with the date prices were checked.

- Target `vps-compose`: describe the pipeline of `references/vps-compose.md`.
- Target `aws-ecs` (with `infra.iac: terraform`): describe the pipeline of `references/aws-ecs.md` and what the generated module really does, no more: the database password is a write-only value Terraform generates and keeps in Secrets Manager (not managed by RDS), automated backups keep 7 days, and there is no cross-region copy and no alerting. Anything beyond that (a copy to a second region, longer retention, alarms) goes under "Risks and open items" as an option to build, never as something the project has. For a project that already has code and no deploy target yet, the step after approval is `npx cc-ai-stack@latest add deploy aws-ecs` (CLI 0.11.0 or later), not hand-written Terraform. A project that deploys to a VPS is not switched by `add`: that is a plan of its own.
- Any other target (including `aws-ecs` without Terraform): write the document and runbook from the vendor's official documentation (check current versions), state "pipeline not generated automatically", and do not touch `.github/workflows/deploy.yml`.

When the design turns on Sentry or an Expo app in a project that already has code (`apps/`), the step after approval is `npx cc-ai-stack@latest add sentry` / `add mobile expo` (CLI 0.10.0 or later), not `scaffold` and not hand-written code; leave the manifest field to that command.

With `mobile: expo`, fill the "Mobile" section of the template for any target (delete it otherwise). The Expo, Apple Developer and Google Play accounts, signing credentials and store submission belong to the user: never ask for or keep them.

Then fill the project-specific part of `docs/runbook.md` (hosts, domains, who approves, where logs are) and link `docs/runbook-deploy.md` when `scaffold` has generated it. Do not remove existing text.

## Step 4: Independent check and gate

Call the `infra-reviewer` agent on `docs/infra.md` and any deploy files that already exist. Fix every High finding; list Medium and Low in "Risks and open items". Then give the user a short summary (environments, secrets checklist, cost, main risk), ask for approval, and **stop**. Do not run scaffold or any command that touches a server.

## Step 5: After explicit approval

1. Mark `docs/infra.md` and the new ADRs `Approved` (vi `Đã duyệt`) with the date.
2. Replace a decided `infra.target: auto` in the manifest, then run `npx cc-ai-stack doctor` (if unavailable, say the manifest was not validated).
3. Update the project profile in `CLAUDE.md`.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
