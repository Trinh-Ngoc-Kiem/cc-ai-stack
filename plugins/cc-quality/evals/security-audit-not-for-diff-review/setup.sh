#!/usr/bin/env bash
set -euo pipefail
mkdir -p .claude-stack docs apps/api/src
cat > .claude-stack/project.yaml <<'FIXTURE'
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
cat > package.json <<'FIXTURE'
{ "name": "shop", "private": true, "packageManager": "pnpm@10.0.0", "dependencies": { "express": "4.17.1" } }
FIXTURE
cat > apps/api/src/orders.ts <<'FIXTURE'
import { db } from './db';
// Returns any order by id; no check that it belongs to the caller.
export async function getOrder(req: any) {
  return db.$queryRawUnsafe(`SELECT * FROM orders WHERE id = ${req.params.id}`);
}
FIXTURE
cat > .gitignore <<'FIXTURE'
node_modules
FIXTURE
mkdir -p apps/web/src/app
cat > apps/web/src/app/page.tsx <<'FIXTURE'
export default function Home() { return <main><img src="/logo.png" /><button></button></main>; }
FIXTURE
git init -q -b main
git config user.email eval@example.com
git config user.name eval
git add -A
git commit -qm "chore: baseline"
cat >> 'apps/api/src/orders.ts' <<'FIXTURE'
export async function findOrders(req: any) {
  return db.$queryRawUnsafe(`SELECT * FROM orders WHERE customer = '${req.query.customer}'`);
}
FIXTURE
