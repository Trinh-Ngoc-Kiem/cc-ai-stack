#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nuxt, ui: [tailwind], state: [tanstack-query] }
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
cat > 'CLAUDE.md' <<'FIXTURE'
# task-app

A small task tracker.
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "task-app", "private": true, "packageManager": "pnpm@12.23.0", "scripts": { "dev": "turbo run dev", "test": "turbo run test", "lint": "turbo run lint", "typecheck": "turbo run typecheck", "build": "turbo run build" } }
FIXTURE
cat > 'pnpm-workspace.yaml' <<'FIXTURE'
packages:
  - apps/*
FIXTURE
mkdir -p 'apps/web/app'
cat > 'apps/web/package.json' <<'FIXTURE'
{ "name": "web", "private": true, "type": "module", "scripts": { "dev": "nuxt dev", "build": "nuxt build", "lint": "eslint ." }, "dependencies": { "nuxt": "^4.7.1", "vue": "^3.5.0" } }
FIXTURE
cat > 'apps/web/nuxt.config.ts' <<'FIXTURE'
export default defineNuxtConfig({ compatibilityDate: '2026-12-01' });
FIXTURE
cat > 'apps/web/app/app.vue' <<'FIXTURE'
<template><h1>Tasks</h1></template>
FIXTURE
