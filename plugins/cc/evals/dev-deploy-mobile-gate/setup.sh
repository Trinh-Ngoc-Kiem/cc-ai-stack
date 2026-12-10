#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: web-mobile
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: expo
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

## Project profile (updated 2026-12-01)
- **Stack:** pnpm monorepo, NestJS, Next.js, Expo
- **Commands:** unit `pnpm test` | mobile build `gh workflow run mobile-release.yml -f profile=preview`
- **Environments:** dev, prod
FIXTURE
mkdir -p 'apps/mobile'
cat > 'apps/mobile/app.json' <<'FIXTURE'
{ "expo": { "name": "task-app", "slug": "task-app", "ios": { "bundleIdentifier": "com.example.taskapp" }, "android": { "package": "com.example.taskapp" } } }
FIXTURE
mkdir -p 'apps/mobile'
cat > 'apps/mobile/eas.json' <<'FIXTURE'
{ "build": { "preview": { "env": { "EXPO_PUBLIC_API_URL": "https://example.com" } }, "production": { "env": { "EXPO_PUBLIC_API_URL": "https://example.com" } } } }
FIXTURE
mkdir -p '.github/workflows'
cat > '.github/workflows/mobile-release.yml' <<'FIXTURE'
# Builds apps/mobile on EAS. Runs only by hand and never submits to a store: that stays your step.
# One-time setup is listed in apps/mobile/README.md.
name: mobile-release

on:
  workflow_dispatch:
    inputs:
      profile:
        description: Build profile in apps/mobile/eas.json
        type: choice
        options: [preview, production]
        default: preview
      platform:
        description: Platform to build
        type: choice
        options: [all, android, ios]
        default: all

permissions:
  contents: read

concurrency:
  group: mobile-release-${{ inputs.profile }}
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    # Set required reviewers on "mobile-prod" before the first run: GitHub creates a missing environment without any.
    environment: ${{ inputs.profile == 'production' && 'mobile-prod' || 'mobile-preview' }}
    env:
      PROFILE: ${{ inputs.profile }}
      PLATFORM: ${{ inputs.platform }}
    steps:
      - uses: actions/checkout@v7
      - name: Check the release settings
        working-directory: apps/mobile
        env:
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
        run: |
          node <<'JS'
          const { existsSync, readFileSync } = require('node:fs');
          const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
          const errors = [];
          if (!process.env.EXPO_TOKEN) errors.push(`Add the secret EXPO_TOKEN to the environment of this run.`);
          const url = json('eas.json').build[process.env.PROFILE]?.env?.EXPO_PUBLIC_API_URL ?? '';
          if (!url.startsWith('https://') || new URL(url).hostname === 'example.com') {
            errors.push(`Set EXPO_PUBLIC_API_URL of the "${process.env.PROFILE}" profile in apps/mobile/eas.json to the https address of the API.`);
          }
          // A store never lets the bundle id change, so the generated one must not reach it.
          if (process.env.PROFILE === 'production' && existsSync('app.json')) {
            const { ios, android } = json('app.json').expo ?? {};
            const generated = [ios?.bundleIdentifier, android?.package].find((id) => id?.startsWith('com.example.'));
            if (generated) errors.push(`Replace the generated bundle id ${generated} in apps/mobile/app.json.`);
          }
          for (const error of errors) console.error(`::error::${error}`);
          process.exit(errors.length ? 1 : 0);
          JS
      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm
      # EAS CLI evaluates app.json and its config plugins, which come from node_modules.
      - run: pnpm install --frozen-lockfile
      - uses: expo/expo-github-action@5273c2136bd09c2a341fe3340d3e767ce5a13015 # v9
        with:
          eas-version: '28.2.0'
          packager: npm
          token: ${{ secrets.EXPO_TOKEN }}
      - name: Start the build on EAS
        working-directory: apps/mobile
        run: eas build --platform "$PLATFORM" --profile "$PROFILE" --non-interactive --no-wait
FIXTURE
