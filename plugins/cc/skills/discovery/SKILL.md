---
name: discovery
description: Turn a product idea into docs/prd.md (goals, users, use cases, non-functional requirements, out of scope, open questions) through short questions, then wait for approval. Use when the user describes a new product or app idea, approves or corrects a draft PRD, asks for requirements or a PRD, or says "viết PRD", "làm rõ yêu cầu", "mình muốn làm một app", "phân tích yêu cầu dự án". Not for the requirements of a single task in an existing codebase (use dev-test-matrix) or for bugs.
---

# Discovery: from idea to PRD

Output is one file, `docs/prd.md`. No architecture, stack debate or code here.

## Step 1: Read

Read `.claude-stack/project.yaml` (name, description, type, `ai.lang`) and the current `docs/prd.md`. If it is already Approved, say so and ask whether to change it; do not rewrite it unasked. If it is a Draft, continue from it.

## Step 2: Ask

Start from what the user already said. Ask only what changes the product, at most 4 questions per round, using `AskUserQuestion` when available, and 2-3 rounds at most. Question bank: `references/questions.md`.

If no idea has been given at all, ask for it in one open question and stop.

Do not fill gaps with invented facts. What you assume goes in the text marked "(assumption)"; what nobody knows yet goes under open questions.

## Step 3: Write `docs/prd.md`

Keep the file's headings; write in `ai.lang`; stay under about 120 lines.

- Header: `Status: Draft` (vi `Trạng thái: Nháp`) and today's date.
- **Goals:** the problem and how success is measured.
- **Users:** who, and what each wants.
- **Use cases:** numbered `UC-01`, each with its main flow in a few lines and priority (must / should / later). The "must" set is the first release.
- **Non-functional:** only ones that matter here, with a number where possible.
- **Out of scope** and **Open questions**.

## Step 4: Gate

Summarise the must-have use cases and the open questions in a few lines, ask the user to approve or correct, and **stop**.

Only after an explicit approval in a later message, set `Status: Approved` (vi `Đã duyệt`) with the date. Open questions that block architecture must be answered first.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
