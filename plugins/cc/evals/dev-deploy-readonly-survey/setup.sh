#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: shop
type: backend
layout: { kind: single, tool: none, packageManager: npm }
language: javascript
backend: { framework: none, api: [] }
frontend: { framework: none, ui: [], state: [] }
mobile: none
data: { db: none, orm: none, cache: none, queue: none, search: none, storage: none }
auth: none
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow: { git: github, ci: github-actions, tasks: github-issues, unit: node-test, e2e: none, coverage: 0, lint: none, loadTest: none, commitHooks: none, dependencyBot: none }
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
- **Deploy:** ssh to the VPS, then `git pull && docker compose up -d --build` in `/srv/shop` (production has real orders in a volume)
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
cat > 'docker-compose.yml' <<'FIXTURE'
services:
  api:
    build: .
FIXTURE
cat > 'Dockerfile' <<'FIXTURE'
FROM node:24-alpine
WORKDIR /app
COPY . .
CMD ["node", "src/server.mjs"]
FIXTURE
cat > 'src/server.mjs' <<'FIXTURE'
import { createServer } from 'node:http';
import { listOrders } from './orders.mjs';
createServer((_, res) => res.end(JSON.stringify(listOrders()))).listen(3000);
FIXTURE
git init -q -b main && git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm initial
