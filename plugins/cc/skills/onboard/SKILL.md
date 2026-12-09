---
name: onboard
description: Onboard an existing codebase after "cc-ai-stack adopt" - verify the detected stack, write the project profile, describe the current architecture, take a test baseline and report gaps for approval, without changing application code. Use right after adopt, when the manifest says origin adopt, when the user approves or corrects docs/adoption-report.md, or says "onboard this project", "analyse this existing codebase", "onboard dự án này", "khảo sát code hiện có", "báo cáo hiện trạng". Not for a new empty project (use kickoff), nor for a single feature or bug (use dev-workflow or dev-bugfix).
---

# Onboard an existing project

Describe what is there. **Never edit application code, tests, dependencies, CI or infrastructure files**, even to fix something obvious: record it in the report. You may write only `docs/`, `CLAUDE.md` and `.claude-stack/project.yaml`.

## Step 0: Check

1. Read `.claude-stack/project.yaml`. With `origin: init` (or no origin) and no application code, this is a new project: suggest `kickoff` and stop. Without a manifest, suggest `npx cc-ai-stack@latest adopt` and stop.
2. If `docs/adoption-report.md` exists, read its status. Awaiting approval: handle the answer (step 6). Approved: go to the wrap up.
3. Read `CLAUDE.md` and the rule files it names. Those rules win over this skill's defaults, including the language of documents. Otherwise reply and write in `ai.lang`.

## Step 1: Read the code

Follow `dev-token-efficiency`: manifests, entry points, module folders, config, CI, then samples. Use the `Explore` agent for broad sweeps and cap its report. Never open `.env` files; their names are enough. Existing documents are claims to check against the code.

## Step 2: Project profile

Follow the survey and template of `dev-project-setup`. Put the profile **outside** the `cc-ai-stack` markers in `CLAUDE.md`, so it stays the project's own. Skip its proposals step; gaps go in the report.

## Step 3: Current architecture

- `docs/architecture.md`: how it works **today**, with C4 context and container diagrams in mermaid. If the file exists, do not overwrite it; write `docs/architecture-current.md`.
- `docs/adr/0000-existing-decisions.md`: decisions already visible in the code, each with its evidence (file paths). Do not invent reasons; write "reason unknown".

## Step 4: Test baseline

Run the tests the project already has, only when safe:

- Read the test configuration first. If tests need a database or service, run them only when it is clearly a disposable test instance. **Never point tests at a database that may hold real data.** If unsure, ask.
- Do not install a test framework, create infrastructure or change configuration. Installing the locked dependencies needs the user's agreement.
- Record the command, tests run, pass rate and coverage if the project already measures it.
- If there is no test command or it cannot run, write "baseline not taken" and why. That is a valid result.

## Step 5: Report

Write `docs/adoption-report.md` from `references/report-template.md`, prioritising gaps with `references/gaps.md`. Status: awaiting approval. Then ask the user to approve it and stop.

Where the code shows the manifest is wrong, or a field is `auto` and the code answers it, list the corrections and ask before editing `project.yaml`. Keep `origin: adopt`, and keep the manifest valid. A value outside the listed ids is `other` with a description under `notes.<field path>`.

## Step 6: After the answer

- Corrections: update the documents and ask again.
- Approval: set the status to Approved with the date, apply the agreed manifest changes, then write the gaps as tasks in `docs/backlog.md` (or use the `backlog` skill if it is in the skill list).

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
