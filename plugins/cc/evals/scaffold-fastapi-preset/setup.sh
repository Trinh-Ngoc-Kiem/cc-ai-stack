#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: python
backend: { framework: fastapi, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: sqlalchemy, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: pytest
  e2e: playwright
  coverage: 80
  lint: eslint-prettier
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
FIXTURE
mkdir -p "$(dirname docs/prd.md)"
cat > docs/prd.md <<'FIXTURE'
# Product requirements: task-app

- **Status:** Approved
- **Updated:** 2026-12-01

## Goals
One person keeps track of daily tasks and sees what is overdue.

## Users
A single owner signing in from a browser.

## Use cases
- UC-01 (must): add, edit, complete and delete a task with a due date.
- UC-02 (must): list overdue and today's tasks.

## Non-functional requirements
Works on mobile browsers. Data is backed up daily.

## Out of scope
Teams, sharing, native apps.

## Open questions
None.
FIXTURE
mkdir -p "$(dirname docs/adr/0000-template.md)"
cat > docs/adr/0000-template.md <<'FIXTURE'
# ADR-NNNN: <decision>

- **Status:** Proposed | Approved
- **Date:** YYYY-MM-DD

## Context

## Options considered

## Decision

## Consequences
FIXTURE
mkdir -p "$(dirname docs/architecture.md)"
cat > docs/architecture.md <<'FIXTURE'
# Architecture

- **Status:** Approved

Next.js web, FastAPI API, PostgreSQL.
FIXTURE
cat > docs/infra.md <<'FIXTURE'
# Infrastructure: task-app

- **Status:** Approved
- **Updated:** 2026-12-03

One VPS with Docker Compose, environments dev and prod, daily backup.
FIXTURE
