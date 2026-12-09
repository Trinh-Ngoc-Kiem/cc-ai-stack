---
name: security-audit
description: Read-only security audit of a whole repository before a release - dependency vulnerabilities, committed secrets and an OWASP-style review of the code - written to docs/security-audit-<date>.md with High, Medium and Low findings. It never fixes anything; each finding becomes a task. Use when the user asks for a security audit, a dependency or vulnerability check, a pre-release security pass, "kiểm tra bảo mật", "audit bảo mật trước release", "quét lỗ hổng thư viện". Not for reviewing a single diff (use the built-in /security-review) and not for fixing a vulnerability (use dev-bugfix).
---

# Security audit

Report only. Do not edit application code, dependencies, configuration or lockfiles, and do not install tools without asking. Never print a secret: show the file, line and kind of secret, with the value redacted.

## Step 1: Scope

Read `.claude-stack/project.yaml` (language, package manager, backend, auth, infra) and `CLAUDE.md`. Without a manifest, infer the stack from the lockfiles. Ask only if scope is unclear: whole repository (default) or what changed since a ref.

## Step 2: Dependencies

Run the audit that matches the package manager, read-only: `pnpm audit --prod`, `npm audit --omit=dev`, `yarn npm audit`, `pip-audit`, `cargo audit`, `govulncheck ./...`. If the tool is missing or the network is off, say so and list it under "Not checked". Record package, installed version, fixed version, severity and whether it is a direct or transitive dependency. Mark dev-only advisories as lower risk.

## Step 3: Secrets

If `gitleaks` is installed, run `gitleaks detect --source . --redact --no-banner`. Otherwise search for key-shaped strings and for `.env*` files that are tracked (`git ls-files`). Check `.gitignore` and `.dockerignore` keep `.env*` out. Report history findings separately: a secret already pushed must be rotated, not just deleted.

## Step 4: Code review against the checklist

Read `references/owasp-checklist.md` and walk it over the code that handles requests, auth, data access, file handling and configuration. Cite `file:line` for each finding and why it is exploitable here. Do not report style, and do not report a risk you did not trace to code.

## Step 5: Write the report

Write `docs/security-audit-<YYYY-MM-DD>.md` in `ai.lang` (create `docs/` if needed): scope and date, summary counts, then findings grouped High / Medium / Low. Each finding has: id, title, location, evidence (redacted), impact, suggested fix. End with "Not checked" (tools missing, areas not read, runtime and infrastructure) so nobody reads a clean report as a guarantee.

## Step 6: Hand over

Do not fix anything. Offer to turn the findings into tasks with `backlog` (several) or `dev-bugfix` (one), and mention the built-in `/security-review` for reviewing the next diff. Stop after the report.

## Wrap up

End with the "Next step" block defined in the `cc` plugin's `next/references/transitions.md` if that plugin is available; otherwise one line naming the next step.
