#!/usr/bin/env node
// SessionStart: say where the project stands in at most three lines.
import { execFileSync } from 'node:child_process';
import { closeSync, openSync, readSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { runHook } from './lib/hook.mjs';
import { findProjectRoot, readManifest } from './lib/manifest.mjs';

const MAX_CHARS = 400;
const FINISHED = /^(approved|done|synced|implemented|superseded|completed|đã duyệt|đã triển khai|đã đồng bộ|đã xong|hoàn thành|thay bằng)/i;
const TEXT = {
  en: { branch: 'branch', open: 'Open', none: 'no document is waiting', hint: 'Run /cc:next for the next step.' },
  vi: { branch: 'nhánh', open: 'Đang dở', none: 'không có tài liệu nào đang chờ', hint: 'Chạy /cc:next để biết bước tiếp theo.' },
};

const list = (dir) => {
  try {
    return readdirSync(dir).map((name) => join(dir, name));
  } catch {
    return [];
  }
};

// Only the header matters, so large documents are not read in full.
function status(file) {
  const buffer = Buffer.alloc(4096);
  const handle = openSync(file, 'r');
  try {
    const head = buffer.toString('utf8', 0, readSync(handle, buffer)).normalize('NFC').split('\n').slice(0, 10);
    for (const line of head) {
      const match = line.match(/^[-*\s]*(?:\*\*)?(?:Status|Trạng thái)(?:\*\*)?\s*:(?:\*\*)?\s*(.+)$/i);
      if (match) return match[1].trim();
    }
    return undefined;
  } finally {
    closeSync(handle);
  }
}

export function openDocuments(root) {
  const docs = join(root, 'docs');
  const files = [
    ...list(docs).filter((f) => /\/(prd|architecture|adoption-report|backlog|plan-[^/]*|test-matrix-[^/]*)\.md$/.test(f)),
    ...list(join(docs, 'adr')).filter((f) => f.endsWith('.md') && !f.endsWith('0000-template.md')),
  ];
  return files
    .flatMap((file) => {
      try {
        const value = status(file);
        // A value with "|" is an unfilled template.
        if (!value || value.includes('|') || FINISHED.test(value)) return [];
        return [{ name: file.slice(root.length + 1), status: value, time: statSync(file).mtimeMs }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.time - a.time);
}

function currentBranch(root) {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim();
  } catch {
    return '';
  }
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function message(cwd) {
  const root = findProjectRoot(cwd);
  const manifest = root && readManifest(root);
  if (!manifest) return undefined;
  const text = TEXT[manifest.lang];
  const branch = currentBranch(root);
  const [first, ...others] = openDocuments(root);
  const open = first
    ? `${text.open}: ${first.name} (${clip(first.status, 60)})${others.length ? ` +${others.length}` : ''}`
    : `${text.open}: ${text.none}`;
  const head = branch ? `cc-ai-stack · ${text.branch} ${clip(branch, 60)}` : 'cc-ai-stack';
  return clip([head, clip(open, 200), text.hint].join('\n'), MAX_CHARS);
}

await runHook(import.meta.url, (input) => message(input.cwd ?? process.cwd()));
