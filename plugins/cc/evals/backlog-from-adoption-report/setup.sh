#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: notes-api
origin: adopt
type: api
layout: { kind: polyrepo, tool: none, packageManager: npm }
language: typescript
backend: { framework: express, api: [rest] }
frontend: { framework: none, ui: [none], state: [none] }
mobile: none
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: auto, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: none
  tasks: github-issues
  unit: none
  e2e: none
  coverage: 80
  lint: none
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
FIXTURE
mkdir -p "$(dirname docs/adoption-report.md)"
cat > docs/adoption-report.md <<'FIXTURE'
# Adoption report: notes-api

- **Status:** Approved
- **Date:** 2026-12-03
- **Commit:** abc1234

## Current state
Express API, no tests, no CI.

## Test baseline
Baseline not taken: there is no test command.

## Gaps
| Priority | Gap | Evidence | Proposed task | Size |
|---|---|---|---|---|
| High | No automated tests | no test script in package.json | Add a test runner and tests for the notes routes | M |
| High | No CI | no workflow files | Run lint and tests on every pull request | S |
| Medium | Passwords stored in plain text | src/index.js line 12 | Hash passwords with bcrypt and migrate existing rows | M |

## Manifest corrections
None.

## Not checked
Production setup.
FIXTURE
mkdir -p "$(dirname src/index.js)"
cat > src/index.js <<'FIXTURE'
export const app = 1;
FIXTURE
