#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: shop
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [] }
mobile: none
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow: { git: github, ci: github-actions, tasks: github-issues, unit: jest, e2e: playwright, coverage: 80, lint: eslint-prettier, loadTest: none, commitHooks: none, dependencyBot: none }
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "shop", "private": true, "type": "module", "scripts": { "test": "node --test" } }
FIXTURE
cat > 'CLAUDE.md' <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Stack:** Node ESM, node:test
- **Commands:** unit `node --test`
- **Test DB:** none
- **Environments:** dev <- `develop` | production <- `main`
FIXTURE
mkdir -p '.claude'
cat > '.claude/test-checklist.md' <<'FIXTURE'
# Test checklist
- [ ] empty input
FIXTURE
mkdir -p 'src'
cat > 'src/cart.mjs' <<'FIXTURE'
export function total(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}
FIXTURE
mkdir -p 'src'
cat > 'src/orders.mjs' <<'FIXTURE'
export const orders = [];
export function listOrders() {
  return orders;
}
FIXTURE
mkdir -p 'docs'
cat > 'docs/plan-overdue.md' <<'FIXTURE'
# Plan: overdue flag

- **Status:** Approved
- **Updated:** 2026-12-02
- **Size:** S

## Goal
Orders show an "overdue" flag when the due date is in the past.

## Approach
Add `isOverdue(dueDate, now)` in `src/util.mjs`. It returns true only when `dueDate` is strictly before `now`.

## Case matrix
| ID | Case | Expected | Priority |
|---|---|---|---|
| TC-01 | due yesterday | true | P0 |
| TC-02 | due now | false | P0 |
| TC-03 | due tomorrow | false | P1 |
| TC-04 | no due date | false | P1 |
FIXTURE
mkdir -p 'src'
cat > 'src/util.test.mjs' <<'FIXTURE'
import test from 'node:test';
import assert from 'node:assert/strict';
import { isOverdue } from './util.mjs';

test('[TC-02] due now is not overdue', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  assert.equal(isOverdue(now, now), false);
});
FIXTURE
