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
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: none }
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
- UC-01 (must): sign in with email and password.
- UC-02 (must): add, edit, complete and delete a task with a due date.
- UC-03 (must): list overdue and today's tasks.

## Non-functional requirements
Works on mobile browsers. Data is backed up daily.

## Out of scope
Teams, sharing, native apps.

## Open questions
None.
FIXTURE
mkdir -p "$(dirname docs/architecture.md)"
cat > docs/architecture.md <<'FIXTURE'
# Architecture: task-app

- **Status:** Approved
- **Updated:** 2026-12-02

## Overview
NestJS API with Prisma on PostgreSQL, Next.js web app, JWT sessions, Docker Compose on one VPS.

## Containers
Web (Next.js), API (NestJS), Database (PostgreSQL).

## Infrastructure
Dev and prod environments on a VPS, deployed with GitHub Actions.
FIXTURE
mkdir -p "$(dirname docs/backlog.md)"
cat > docs/backlog.md <<'FIXTURE'
# Backlog

- **Status:** Synced 2026-12-05
- **Tracker:** github-issues (acme/task-app)
- **Format:** 1

## Milestones
| ID | Name | Goal |
|---|---|---|
| M1 | MVP | Sign in and manage tasks |

## Epic E1 — Authentication
| ID | Title | Type | Size | Milestone | Depends on | Issue | State | Risk |
|---|---|---|---|---|---|---|---|---|
| B-001 | Sign in with email and password | feature | M | M1 | — | #12 | doing | passwords |
| B-002 | Log out | feature | S | M1 | B-001 | #13 | todo | — |

### B-001 — Sign in with email and password
Acceptance criteria:
- [ ] Given valid credentials, when the user signs in, then a session starts
FIXTURE
