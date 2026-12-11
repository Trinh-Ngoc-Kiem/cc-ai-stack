// Works out what "adopt" would change, without writing anything.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { readAsset } from '../assets-dir';
import { hashOf, MANAGED_PATH, readManaged, readText, resolveTarget, saveManaged, stamped, statOrNull, type Managed } from '../fs/writer';
import { translate } from '../i18n/i18n';
import { MANIFEST_PATH, serializeManifest } from '../manifest/io';
import type { Manifest } from '../manifest/schema';
import { mergeJson, type JsonPatch } from '../merge/json';
import { findBlock, upsertBlock, type BlockStyle } from '../merge/markdown-block';
import { githubTemplates, hasGithubTemplate } from '../render/github';
import { render } from '../render/render';

export type Level = 0 | 1 | 2;
export type Change = { path: string; before?: string; after: string };
export type Plan = { changes: Change[]; managed: Managed; notes: string[] };

const SETTINGS = '.claude/settings.json';
const RULE_FILES = /^(AGENTS\.md|GEMINI\.md|\.cursorrules|\.cursor\/rules\/.+|\.windsurf(rules|\/rules\/.+)|\.github\/copilot-instructions\.md)$/;

export const blockHash = (block: string): string => hashOf(block.replace(/\r\n/g, '\n'));

// "auto" and "none" say nothing about the code; "other" is described in the notes.
function profile(manifest: Manifest): Record<string, unknown> {
  const walk = (value: unknown, path: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => walk(item, path)).filter((item) => item !== '');
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, walk(child, path ? `${path}.${key}` : key)]));
    }
    if (value === 'auto' || value === 'none') return '';
    return value === 'other' ? manifest.notes[path] : value;
  };
  const { notes, ...fields } = manifest;
  const known = walk(fields, '') as Manifest;
  const join = (...values: string[]) => values.filter(Boolean).join(' ');
  const part = (label: string, value: string) => (value ? `${label} ${value}` : '');
  return {
    ...known,
    stack: [
      join(known.type, known.language),
      part('backend', known.backend.framework),
      part('frontend', known.frontend.framework),
      part('mobile', known.mobile),
    ].filter(Boolean).join('; '),
    database: join(known.data.db, known.data.orm),
    repository: join(known.layout.kind, known.layout.packageManager),
    tests: join(known.workflow.unit, known.workflow.e2e),
    otherApps: notes.layout ?? '',
  };
}

export function planAdoption(input: {
  root: string;
  manifest: Manifest;
  level: Level;
  existingAgents: string[];
  ignoresLocalSettings: boolean;
}): Plan {
  const { root, manifest, level } = input;
  const { lang, agents } = manifest.ai;
  const t = translate(lang);
  const managed = readManaged(root);
  const changes: Change[] = [];
  const notes: string[] = [];

  // Files this tool created earlier are not the project's own rules, so a second run stays identical.
  const rules = input.existingAgents.filter((p) => RULE_FILES.test(p) && !managed.blocks?.[p]?.createdFile);
  const data = {
    ...profile(manifest),
    rules: rules.map((p) => `\`${p}\``).join(', '),
    hasManifest: level > 0 || statOrNull(resolveTarget(root, MANIFEST_PATH)) !== null,
  };
  const template = (path: string, values: object = data) => render(readAsset(`templates/${lang}/${path}`), values);

  // A symlinked target would write somewhere else; leave it to the user.
  const read = (path: string): { text: string | undefined } | undefined => {
    try {
      return { text: readText(root, path) };
    } catch (error) {
      if (!(error as Error).message.includes('is a symlink')) throw error;
      notes.push(t('adopt.symlink', { path }));
      return undefined;
    }
  };

  const block = (path: string, body: string, style: BlockStyle) => {
    const current = read(path);
    if (!current) return;
    const before = current.text;
    const existing = findBlock(before ?? '', style);
    const record = managed.blocks?.[path];
    const after = upsertBlock(before ?? '', body, style);
    if (after === before) return;
    if (existing !== undefined && (!record || blockHash(existing) !== record.hash)) {
      notes.push(t('adopt.edited', { path }));
      return;
    }
    changes.push({ path, before, after });
    (managed.blocks ??= {})[path] = {
      hash: blockHash(findBlock(after, style)!),
      createdFile: record?.createdFile ?? before === undefined,
      style,
    };
  };

  const settings = () => {
    const current = read(SETTINGS);
    if (!current) return;
    const patch = JSON.parse(readAsset('templates/common/claude/settings.json')) as JsonPatch;
    let merged;
    try {
      merged = mergeJson(current.text, patch);
    } catch (error) {
      throw new Error(`${SETTINGS}: ${(error as Error).message}`, { cause: error });
    }
    notes.push(...merged.conflicts.map((key) => t('adopt.conflict', { path: SETTINGS, key })));
    if (!merged.added.length) return;
    changes.push({ path: SETTINGS, before: current.text, after: merged.text });
    const record = managed.json?.[SETTINGS];
    const names = new Set(merged.added.map((e) => e.path.join('.')));
    (managed.json ??= {})[SETTINGS] = {
      createdFile: record?.createdFile ?? current.text === undefined,
      keys: [...(record?.keys.filter((e) => !names.has(e.path.join('.'))) ?? []), ...merged.added],
      parents: [...new Set([...(record?.parents ?? []), ...merged.parents])],
      blanks: { ...merged.blanks, ...record?.blanks },
    };
  };

  const file = (path: string, content: () => string) => {
    const current = read(path);
    if (!current || current.text !== undefined) return;
    const after = content();
    changes.push({ path, after });
    managed.files[path] = hashOf(after);
  };

  if (level > 0) file(MANIFEST_PATH, () => serializeManifest(manifest));
  block('CLAUDE.md', template('adopt/claude-block.md'), 'html');
  settings();
  if (level > 0) {
    if (agents.some((a) => a !== 'claude-code')) {
      block('AGENTS.md', template('adopt/agents-block.md', { ...data, rules: rules.filter((p) => p !== 'AGENTS.md').map((p) => `\`${p}\``).join(', ') }), 'html');
    }
    file('.claude/test-checklist.md', () => readAsset('templates/common/claude/test-checklist.md'));
    const docs = { ...manifest, description: manifest.description ?? '' };
    for (const path of ['docs/adr/0000-template.md', 'docs/plan.md', 'docs/test-matrix.md', 'docs/runbook.md']) {
      file(path, () => template(path, docs));
    }
    // Existing templates in any place GitHub reads are the project's own; leave them alone.
    for (const { path, content } of githubTemplates(manifest)) {
      if (!hasGithubTemplate(root, path.includes('ISSUE_TEMPLATE') ? 'issue' : 'pullRequest')) file(path, () => String(content));
    }
    if (!input.ignoresLocalSettings) block('.gitignore', '.claude/settings.local.json', 'hash');
  }
  return { changes, managed, notes };
}

export function applyPlan(root: string, { changes, managed }: Plan): string[] {
  const targets = changes.map((change) => ({ ...change, target: resolveTarget(root, change.path) }));
  for (const { target, before, after } of targets) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, after, { flag: before === undefined ? 'wx' : 'w' });
  }
  saveManaged(root, stamped(managed));
  return [...changes.map((c) => c.path), MANAGED_PATH];
}
