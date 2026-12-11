# Next step: block format and transitions

Single source for every `cc` skill. Reference it; do not copy the table elsewhere.

## Block format

Labels and text in the user's language (`ai.lang` in `.claude-stack/project.yaml` if present).

```
── Next step ──────────────────────────────────
✔ Done:     Plan approved → docs/plan-login.md
→ Next:     Implement the plan
  Model:    /model sonnet
  Session:  /clear  (plan and matrix are saved in docs/)
  Command:  /cc:dev-implement docs/plan-login.md
  Re-read:  docs/plan-login.md, docs/test-matrix-login.md
  Note:     This step changes code; run it only when you agree to implement
───────────────────────────────────────────────
```

Vietnamese labels: `Bước tiếp theo`, `Xong`, `Tiếp`, `Model`, `Session`, `Lệnh`, `Đọc lại`, `Lưu ý`.

Rules:

- Use model aliases (`opus`, `sonnet`, `haiku`), never version names.
- Only suggest. Never switch the model or run `/clear` yourself.
- Recommend `/clear` only when everything needed is saved in files; save first.
- Omit lines that do not apply. Omit `Re-read` when there is no file.
- Suggest only commands that exist. If a row is marked _planned_ and its skill is not in the skill list, describe the step in words and give the "Until then" option. (No row is planned at the moment.)
- Skip the block when a skill was only a small helper inside a larger step that is still running.

## Transitions

| Just finished | Next | Model | `/clear`? | Command |
|---|---|---|---|---|
| `cc-ai-stack init` | Kickoff | opus | new session | `/cc:kickoff` |
| `cc-ai-stack adopt` (L2) | Onboard | opus | new session | `/cc:onboard` |
| `cc-ai-stack adopt` (L0/L1) | Write the project profile | sonnet | new session | `/cc:dev-project-setup` or `/cc:onboard` |
| Adoption report awaiting approval | Approve the report | opus | No | `/cc:onboard` |
| PRD awaiting approval | Approve the requirements | opus | No | `/cc:discovery` |
| PRD approved | Architecture + ADR | opus | Yes | `/cc:architecture` |
| ADR awaiting approval | Approve the decisions | opus | No | `/cc:architecture` |
| Architecture approved | Infrastructure and operations | opus | Yes | `/cc:infra` |
| `docs/infra.md` awaiting approval | Approve the infrastructure | opus | No | `/cc:infra` |
| Infrastructure approved | Scaffold the base code | sonnet | Yes | `/cc:scaffold` |
| Matrix awaiting approval | Approve, then write the plan | opus | No | `/cc:dev-workflow` |
| Matrix + plan approved | Implement | sonnet | Yes | `/cc:dev-implement docs/plan-<x>.md` |
| Implementation green, size M/L or risky | Independent review | sonnet (subagent runs opus) | No | `/cc:dev-review` |
| Review done, or size S green | Exploratory browser test, then PR | sonnet | No | `/cc:dev-implement` |
| PR open | Review and merge the PR (user) | — | — | — |
| PR merged | Deploy | sonnet | Yes | `/cc:dev-deploy dev` |
| Deploy done | Next task | opus | Yes | `/cc:next` or `/cc:dev-workflow #<issue>` |
| Bug fixed and green | Back to the interrupted step, or PR | sonnet | No | — |
| Bug found at any time | Bugfix | sonnet (opus if cause unclear) | Depends | `/cc:dev-bugfix` |
| Adoption report approved | Improvement backlog | opus | Yes | `/cc:backlog` |
| `cc-ai-stack update` or `add` left conflicts or files in `.claude-stack/pending/` (takes precedence over the two rows below) | Resolve the markers, merge each pending file by hand and delete it, run lint, tests and build, then PR | sonnet | No | — |
| `cc-ai-stack update` or `add` done, nothing left to merge | Review the diff, run lint, tests and build, then commit and PR | sonnet | No | — |
| `cc-ai-stack add sentry` or `add mobile expo` | `pnpm install` and any other command the CLI printed (FastAPI: `uv lock --directory apps/api`), update the project profile; then `/cc:infra` if production needs the new variables | sonnet | No | `/cc:dev-project-setup` |
| Scaffold green, CI passing | Backlog | opus | Yes | `/cc:backlog` |
| Backlog awaiting approval | Approve the backlog | opus | No | `/cc:backlog` |
| Backlog approved, not synced | Create the GitHub issues (dry run, then confirm) | sonnet | No | `/cc:backlog` |
| Backlog synced | First task | opus | Yes | `/cc:dev-workflow #<issue>` |
| Project profile written | First task | opus | Yes | `/cc:dev-workflow` |
| Long session, context nearly full | Save state to the plan, hand over | keep | Yes, after updating the plan | `/cc:dev-token-efficiency` |

## Optional: only when the `cc-quality` plugin is enabled

Suggest these only if `/cc-quality:...` appears in the skill list; otherwise leave them out.

| Just finished | Next | Model | `/clear`? | Command |
|---|---|---|---|---|
| Implementation green before a release | Security audit (read-only report) | opus | No | `/cc-quality:security-audit` |
| A frontend is deployed or running | Accessibility and performance check | sonnet | No | `/cc-quality:web-quality` |
