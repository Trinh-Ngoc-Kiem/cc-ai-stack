#!/usr/bin/env node
// PostToolUse: format the edited file with the project's own formatter.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { runHook } from './lib/hook.mjs';
import { findProjectRoot, readManifest } from './lib/manifest.mjs';

const JS = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts', '.json', '.css'];
// Markdown is left alone: reformatting it would touch managed blocks and the backlog tables.
const FORMATTERS = {
  'eslint-prettier': {
    bin: 'prettier',
    args: ['--write', '--ignore-unknown', '--log-level', 'silent'],
    extensions: new Set([...JS, '.scss', '.less', '.html', '.vue', '.yaml', '.yml']),
  },
  biome: { bin: 'biome', args: ['format', '--write'], extensions: new Set([...JS, '.jsonc']) },
};

/** Returns { command, args, cwd } for the formatter run, or undefined when it must not run. */
export function plan(input) {
  const file = input.tool_input?.file_path;
  if (!file) return undefined;
  const path = resolve(input.cwd ?? process.cwd(), file);
  const root = findProjectRoot(dirname(path));
  const manifest = root && readManifest(root);
  const formatter = manifest?.format && FORMATTERS[manifest.lint];
  if (!formatter || !formatter.extensions.has(extname(path)) || !existsSync(path)) return undefined;
  const parts = relative(root, path).split(sep);
  if (parts.includes('node_modules') || parts[0] === '.claude-stack') return undefined;
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const command = join(dir, 'node_modules', '.bin', formatter.bin);
    if (existsSync(command)) return { command, args: [...formatter.args, path], cwd: dir };
    if (dir === root) return undefined;
  }
}

await runHook(import.meta.url, (input) => {
  const run = plan(input);
  if (run) execFileSync(run.command, run.args, { cwd: run.cwd, stdio: 'ignore', timeout: 10_000 });
});
