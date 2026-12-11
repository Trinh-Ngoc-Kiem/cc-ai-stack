#!/usr/bin/env node
// `npm create cc-ai-stack <dir> -- <options>` is `cc-ai-stack init <dir> <options>`.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const cli = createRequire(import.meta.url).resolve('cc-ai-stack/dist/index.js');
const { status, error } = spawnSync(process.execPath, [cli, 'init', ...process.argv.slice(2)], { stdio: 'inherit' });
if (error) console.error(error.message);
process.exitCode = status ?? 1;
