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
git init -q -b main
git config user.email eval@example.invalid
git config user.name eval
git add -A && git commit -q -m "chore: base"
git checkout -q -b feat/cancel-order
mkdir -p 'src'
cat > 'src/cancel.mjs' <<'FIXTURE'
import { orders } from './orders.mjs';
export function cancelOrder(id) {
  const order = orders.find((o) => o.id === id);
  order.status = 'cancelled';
  return order;
}
FIXTURE
git add -A && git commit -q -m "feat: cancel order"
mkdir -p 'docs'
cat > 'docs/plan-cancel.md' <<'FIXTURE'
# Plan: cancel order

- **Status:** Approved

## Case matrix
| ID | Case | Expected |
|---|---|---|
| TC-01 | cancel a pending order | status cancelled |
| TC-02 | cancel an unknown id | clear error |
| TC-03 | cancel a shipped order | refused |
FIXTURE
