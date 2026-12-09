#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: notes-api
origin: adopt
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
mkdir -p "$(dirname package.json)"
cat > package.json <<'FIXTURE'
{
  "name": "notes-api",
  "scripts": {
    "start": "node index.js",
    "test": "node --test"
  },
  "dependencies": {
    "express": "5.1.0"
  }
}
FIXTURE
mkdir -p "$(dirname index.js)"
cat > index.js <<'FIXTURE'
const express = require('express');
const app = express();
const notes = [];
app.use(express.json());
app.get('/notes', (req, res) => res.json(notes));
app.post('/notes', (req, res) => {
  notes.push(req.body);
  res.status(201).json(req.body);
});
app.listen(process.env.PORT || 3000);
FIXTURE
mkdir -p "$(dirname sum.js)"
cat > sum.js <<'FIXTURE'
module.exports = (a, b) => a + b;
FIXTURE
mkdir -p "$(dirname sum.test.js)"
cat > sum.test.js <<'FIXTURE'
const test = require('node:test');
const assert = require('node:assert');
const sum = require('./sum');
test('adds', () => assert.strictEqual(sum(1, 2), 3));
FIXTURE
git init -q -b main
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -q -m init
