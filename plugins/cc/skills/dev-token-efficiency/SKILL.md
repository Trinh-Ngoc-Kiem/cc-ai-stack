---
name: dev-token-efficiency
description: Keep context and token cost low in Claude Code without losing quality - selective reading, filtered test logs, limited MCP browser use, hand-off through files, capped subagent reports, model choice, MCP cleanup and measuring usage. Use when the user complains about tokens or limits, in long sessions, before reading or running something with large output, or says "context is full", "save cost", "tối ưu token", "tiết kiệm chi phí", "context đầy".
---

# Token efficiency

Most tokens go not into thinking but into **what is loaded into context**: whole files, long test logs, DOM and screenshots, long subagent results. Everything loaded is resent on later turns, so cutting input compounds. Cutting input is the main lever; model choice is second.

The goal is the same quality with less input. Never skip a check to save.

## While working

**Read selectively.**
- Search first (`grep`, function names), read line ranges, the head or tail of long files.
- Do not reread what this session already read, or a file just edited merely to confirm.
- Cap command output: `| head -n 40`, `| tail -n 20`, `grep -c`. Send large output to a temp file and read only what is needed.

**Run tests compactly.**
- Use the project's compact commands (`scripts/`, `test:agent`). Otherwise see the flags table in `../dev-project-setup/references/stacks.md`.
- After each edit run only related tests; the full suite once before done and in CI.
- Read only failures, and only the first lines of tracebacks.
- Turn a long, error-prone environment setup command into a script once.

**MCP browser use is the most expensive.**
- Repeated checks become spec files run by CLI: the agent reads only pass or fail, and the test persists.
- Use MCP to explore new UI or debug a hard-to-reproduce bug.
- In-page scripts return small objects. Prefer text or accessibility snapshots; screenshot only to judge layout.
- Delegate long exploration to a subagent.

**Subagents.**
- Use for a clean context or long read-only work, not small jobs, since each starts cold.
- Give the file paths to read and require a structured report with a line cap (e.g. 30 to 40).

## Between steps and sessions

- **Hand over through files.** The plan and matrix in `docs/` are the shared memory. After approval, `/clear` and start a session reading only those. Update the files before `/clear`, because anything only in the conversation is lost.
- `/compact` for a long session on the same task; `/clear` when switching tasks.
- Switch models at a task boundary together with `/clear`, not midway: the cache is per model.
- Keep `CLAUDE.md` short since it loads every session; long procedures go into skills or scripts.

## Model choice (rule of thumb, no data yet)

| Work | Suggested model |
|---|---|
| Mechanical: PR text, bulk rename, doc edits, log summaries | haiku |
| Implementation, tests, medium matrix, survey leading to a plan | sonnet |
| Large plans, sensitive reviews, hard multi-module bugs | opus |

A survey leading to a plan needs understanding, so do not drop to the cheapest. A subagent's `model:` frontmatter can pin it.

## MCP and third-party tools

- Each MCP server adds tool definitions (or at least names) to context. Disable unused ones per project with `/mcp`. Configure `.mcp.json` per project; claude.ai account connectors are not in it.
- Every MCP runs code with the user's rights. Pin versions (no `@latest`), read the source, add only with evidence of need.
- **Measure before optimising.** `ccusage` (third-party CLI reading local logs) reports tokens by session, day and model. Install a fixed version released a few weeks earlier from an `https` registry (`npm install -g ccusage@<version> --registry https://registry.npmjs.org/ --ignore-scripts`), since it releases almost daily and ships native binaries. Use `ccusage daily --since YYYYMMDD --compact --no-color` or `ccusage session`. Costs are list-price estimates, not the bill.
- Try symbol-level navigation tools (such as Serena) only when the repo is large enough for plain search to be a problem, and version-aware docs tools (such as Context7) when the agent often guesses library APIs wrong.

## Wrap up

When this skill was used to hand over a session, end with the "Next step" block defined in `../next/references/transitions.md`.
