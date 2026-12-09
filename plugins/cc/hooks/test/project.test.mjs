import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { plan } from '../scripts/format.mjs';
import { parseYamlMap, readManifest } from '../scripts/lib/manifest.mjs';
import { message } from '../scripts/session-start.mjs';

const temp = [];
after(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function project(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cc-hooks-'));
  temp.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const manifest = ({ lang = 'en', lint = 'eslint-prettier', extra = '', hooks = '' } = {}) =>
  `schemaVersion: 1\nname: x\n${extra}workflow:\n  git: github\n  lint: ${lint}\nai:\n  agents:\n    - claude-code\n  lang: ${lang}\n${hooks}`;

const MANIFEST = '.claude-stack/project.yaml';
const script = (name) => fileURLToPath(new URL(`../scripts/${name}.mjs`, import.meta.url));
const spawn = (name, input) => spawnSync(process.execPath, [script(name)], { input: JSON.stringify(input), encoding: 'utf8' });

describe('manifest reader', () => {
  it('reads flow style', () => {
    const root = project({ [MANIFEST]: 'schemaVersion: 1\nworkflow: { git: github, lint: biome }\nai: { agents: [claude-code, codex], lang: vi, hooks: { format: false } }\n' });
    assert.deepEqual(readManifest(root), { lang: 'vi', lint: 'biome', format: false });
  });

  it('skips block scalars and comments', () => {
    const map = parseYamlMap('description: |\n  ai:\n    lang: vi\n\nai: # comment\n  lang: "en" # why\n');
    assert.deepEqual(map, { ai: { lang: 'en' } });
  });

  it('turns formatting on for init and off for adopt unless overridden', () => {
    const read = (options) => readManifest(project({ [MANIFEST]: manifest(options) })).format;
    assert.equal(read({}), true);
    assert.equal(read({ extra: 'origin: init\n' }), true);
    assert.equal(read({ extra: 'origin: adopt\n' }), false);
    assert.equal(read({ extra: 'origin: adopt\n', hooks: '  hooks:\n    format: true\n' }), true);
    assert.equal(read({ hooks: '  hooks:\n    format: false\n' }), false);
  });

  it('treats an unreadable manifest as absent', () => {
    assert.equal(readManifest(project()), undefined);
    assert.equal(readManifest(project({ [MANIFEST]: '::: not yaml' })), undefined);
  });
});

describe('format hook', () => {
  const PRETTIER = 'node_modules/.bin/prettier';
  const base = (files = {}, options) => project({ [MANIFEST]: manifest(options), 'src/a.ts': 'x', [PRETTIER]: '', ...files });
  const edit = (root, file = 'src/a.ts') => plan({ cwd: root, tool_input: { file_path: join(root, file) } });

  it('runs the local prettier on the edited file', () => {
    const root = base();
    const run = edit(root);
    assert.equal(run.command, join(root, PRETTIER));
    assert.equal(run.args.at(-1), join(root, 'src/a.ts'));
    assert.equal(run.cwd, root);
  });

  it('prefers the nearest package binary', () => {
    const root = base({ 'apps/web/node_modules/.bin/prettier': '', 'apps/web/src/b.tsx': 'x' });
    assert.equal(edit(root, 'apps/web/src/b.tsx').cwd, join(root, 'apps/web'));
  });

  it('runs biome for biome projects', () => {
    const root = base({ 'node_modules/.bin/biome': '' }, { lint: 'biome' });
    assert.deepEqual(edit(root).args.slice(0, 2), ['format', '--write']);
  });

  it('does nothing without a manifest, a binary or a supported file, or when off', () => {
    assert.equal(edit(project({ 'src/a.ts': 'x', [PRETTIER]: '' })), undefined);
    assert.equal(edit(project({ [MANIFEST]: manifest(), 'src/a.ts': 'x' })), undefined);
    assert.equal(edit(base({}, { lint: 'none' })), undefined);
    assert.equal(edit(base({}, { extra: 'origin: adopt\n' })), undefined);
    assert.equal(edit(base({ 'README.md': 'x' }), 'README.md'), undefined);
    assert.equal(edit(base({ 'node_modules/p/i.js': 'x' }), 'node_modules/p/i.js'), undefined);
    assert.equal(edit(base(), 'src/missing.ts'), undefined);
    assert.equal(plan({ tool_input: {} }), undefined);
  });

  it('executes the formatter and stays silent when it fails', () => {
    const root = base();
    const bin = join(root, PRETTIER);
    writeFileSync(bin, '#!/bin/sh\nfor f; do :; done\necho formatted > "$f"\necho noise\nexit 1\n');
    chmodSync(bin, 0o755);
    const result = spawn('format', { cwd: root, tool_input: { file_path: 'src/a.ts' } });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
    assert.equal(readFileSync(join(root, 'src/a.ts'), 'utf8'), 'formatted\n');
  });
});

describe('session start', () => {
  it('is silent outside a cc-ai-stack project', () => {
    const root = project({ 'docs/prd.md': '- **Status:** Draft\n' });
    assert.equal(message(root), undefined);
    assert.equal(spawn('session-start', { cwd: root }).stdout, '');
  });

  it('says nothing is waiting when there are no documents', () => {
    assert.match(message(project({ [MANIFEST]: manifest() })), /no document is waiting\nRun \/cc:next/);
  });

  it('names the unfinished document and the branch', () => {
    const root = project({
      [MANIFEST]: manifest(),
      'docs/prd.md': '# PRD\n\n- **Status:** Approved 2026-01-01\n',
      'docs/plan-login.md': '# Plan\n\n- **Status:** Draft\n',
      'docs/adr/0000-template.md': '- **Status:** Proposed\n',
    });
    execFileSync('git', ['init', '-q', '-b', 'feat/login', root]);
    const output = spawn('session-start', { cwd: join(root, 'docs') }).stdout;
    assert.equal(output, 'cc-ai-stack · branch feat/login\nOpen: docs/plan-login.md (Draft)\nRun /cc:next for the next step.');
  });

  it('treats finished and template statuses as done', () => {
    const root = project({
      [MANIFEST]: manifest(),
      'docs/prd.md': '- **Status:** Approved\n',
      'docs/architecture.md': 'Status: Approved\n',
      'docs/backlog.md': '- **Status:** Synced 2026-12-10\n',
      'docs/plan-a.md': '- **Status:** Implemented\n',
      'docs/plan-b.md': '- **Status:** Draft | Approved | Implemented\n',
      'docs/adr/0001-db.md': '- **Trạng thái:** Đã duyệt\n',
    });
    assert.match(message(root), /no document is waiting/);
  });

  it('answers in Vietnamese and stays within three short lines', () => {
    const files = { [MANIFEST]: manifest({ lang: 'vi' }) };
    for (let i = 0; i < 5; i++) files[`docs/plan-${'x'.repeat(200 - i)}.md`] = `- **Trạng thái:** Nháp ${'y'.repeat(300)}\n`;
    const output = message(project(files));
    assert.match(output, /Đang dở: docs\/plan-/);
    assert.match(output, /\/cc:next/);
    assert.ok(output.length <= 400);
    assert.equal(output.split('\n').length, 3);
  });
});
