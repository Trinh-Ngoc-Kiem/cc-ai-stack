#!/usr/bin/env node
// A stand-in for the GitHub CLI: keeps its state in the JSON file named by GH_STUB_STATE.
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';

const file = process.env.GH_STUB_STATE;
const state = JSON.parse(readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
state.calls.push(args);
const flag = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
let out = '';
let code = 0;
const [a, b] = args;
if (a === 'auth') code = state.authenticated ? 0 : 1;
else if (a === 'label' && b === 'list') out = JSON.stringify(state.labels.map((name) => ({ name })));
else if (a === 'label' && b === 'create') state.labels.push(args[2]);
else if (a === 'api' && args.includes('--paginate')) out = state.milestones.join('\n');
else if (a === 'api') state.milestones.push(flag('-f').find((f) => f.startsWith('title=')).slice(6));
else if (a === 'issue' && b === 'list') out = JSON.stringify(state.issues);
else if (a === 'issue' && b === 'create') {
  const number = 1 + state.issues.length;
  state.issues.push({ number, body: readFileSync(0, 'utf8') });
  out = `https://github.com/acme/app/issues/${number}`;
} else code = 2;
writeFileSync(file, JSON.stringify(state));
if (code && a !== 'auth') process.stderr.write(`stub: unexpected ${args.join(' ')}\n`);
if (code && a === 'auth') process.stderr.write('You are not logged into any GitHub hosts.\n');
process.stdout.write(out);
process.exit(code);
