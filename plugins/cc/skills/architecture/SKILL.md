---
name: architecture
description: Decide the architecture from an approved PRD and record it as ADRs plus docs/architecture.md with C4 context and container diagrams, resolving every "auto" choice in the project manifest. Use after the PRD is approved, when the user approves or corrects proposed ADRs or docs/architecture.md, or when the user asks for architecture, an ADR, a tech choice for a new project, or says "thiết kế kiến trúc", "chọn công nghệ", "viết ADR". Not for the design of a single task in an existing codebase (use dev-workflow).
---

# Architecture and decisions

## Step 1: Check the inputs

Read `docs/prd.md` and `.claude-stack/project.yaml`. If the PRD is not Approved (`Đã duyệt`), say so, offer to finish it with `discovery`, and **stop**; write nothing.

Existing approved ADRs stay. A changed decision is a new ADR that supersedes the old one.

## Step 2: Decide what needs deciding

1. Fields set to `auto` in the manifest.
2. Choices the PRD makes questionable (for example realtime needs with only REST declared). Raise them; never change a declared choice silently.
3. `other` choices: read `notes` and check current documentation.

For each open decision with real alternatives, get a comparison of 2-3 options from the `architect` agent (one call may cover several; without subagents, compare yourself). Ask the user to choose with `AskUserQuestion`, recommended option first. If nothing is open, do not spawn the agent.

## Step 3: Write

All in `ai.lang`, status `Proposed` (vi `Đề xuất`):

- `docs/adr/000N-<slug>.md` from `docs/adr/0000-template.md`, numbered from 0001. One ADR per significant decision; the declared stack as a whole may be one ADR giving the reasons it fits the PRD.
- `docs/architecture.md`, with a `Status` header: overview, C4 context and container diagrams (`references/diagrams.md`), main data entities, how each non-functional requirement is met, risks, and a short **Infrastructure** summary (target from `infra.*`, one line each for environments and CI/CD) that links to `docs/infra.md`. The `infra` skill owns the details.

Check that each "must" use case is supported by some container.

## Step 4: Gate

List the decisions in one line each with the main trade-off, ask for approval, and **stop**. Until then, do not edit the manifest or write code.

## Step 5: After explicit approval

1. Mark the ADRs and `docs/architecture.md` `Approved` (vi `Đã duyệt`) with the date.
2. Replace each decided `auto` in `.claude-stack/project.yaml` with the chosen id. A choice outside the known ids is `other` plus a `notes."<field.path>"` entry. Then run `npx cc-ai-stack doctor`, which rejects an invalid manifest; if the CLI is unavailable, say the manifest was not validated.
3. Update the project profile in `CLAUDE.md`.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
