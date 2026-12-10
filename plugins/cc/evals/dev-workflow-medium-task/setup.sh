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
cat > 'src/server.mjs' <<'FIXTURE'
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { listOrders } from './orders.mjs';

// The caller's role comes from the session middleware of the real gateway.
export const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/api/orders') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify(listOrders()));
  }
  if (req.method === 'GET' && req.url === '/') {
    res.setHeader('content-type', 'text/html');
    return res.end(await readFile('web/index.html'));
  }
  res.statusCode = 404;
  res.end();
});
FIXTURE
mkdir -p web
cat > 'web/index.html' <<'FIXTURE'
<!doctype html>
<h1>Orders (admin)</h1>
<ul id="orders"></ul>
<script type="module">
  const orders = await (await fetch('/api/orders')).json();
  document.querySelector('#orders').innerHTML = orders.map((o) => `<li>#${o.id} ${o.status}</li>`).join('');
</script>
FIXTURE
cat > 'src/orders.mjs' <<'FIXTURE'
export const orders = [{ id: 1, status: 'paid' }, { id: 2, status: 'new' }];
export function listOrders() {
  return orders;
}
FIXTURE
