#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: auto, orm: prisma, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: jest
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
mkdir -p "$(dirname docs/adr/0001-database.md)"
cat > docs/adr/0001-database.md <<'FIXTURE'
# ADR-0001: Database

- **Status:** Proposed
- **Date:** 2026-12-02

## Decision
PostgreSQL (manifest id `postgres`).
FIXTURE
mkdir -p "$(dirname docs/architecture.md)"
cat > docs/architecture.md <<'FIXTURE'
# Architecture

- **Status:** Proposed

Next.js web, NestJS API, PostgreSQL.

## Infrastructure
One VPS with Docker Compose.
FIXTURE
mkdir -p "$(dirname CLAUDE.md)"
cat > CLAUDE.md <<'FIXTURE'
# task-app

## Project profile
- **Data:** auto with prisma
FIXTURE
