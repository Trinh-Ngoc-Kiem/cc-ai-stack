#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: notes-api
origin: init
type: auto
layout: { kind: polyrepo, tool: none, packageManager: npm }
language: other
backend: { framework: express, api: [rest] }
frontend: { framework: none, ui: [none], state: [none] }
mobile: none
data: { db: auto, orm: auto, cache: none, queue: none, search: none, storage: none }
auth: auto
aiFeatures: none
infra: { target: auto, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: auto
  ci: none
  tasks: auto
  unit: none
  e2e: none
  coverage: 80
  lint: none
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
notes: { language: JavaScript }
FIXTURE
mkdir -p "$(dirname CLAUDE.md)"
cat > CLAUDE.md <<'FIXTURE'
# notes-api

<!-- cc-ai-stack:begin -->
## AI workflow (cc-ai-stack)

The detected stack is in `.claude-stack/project.yaml`; correct it when the code says otherwise.

**Existing rules take priority** over this block: everything else in this file.

### Project profile (detected, not verified: run `/cc:onboard`)

- **Stack:** JavaScript; backend express
<!-- cc-ai-stack:end -->
FIXTURE
