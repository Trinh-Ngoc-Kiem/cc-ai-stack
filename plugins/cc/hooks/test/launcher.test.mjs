import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, symlinkSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const hooks = JSON.parse(readFileSync(join(root, 'hooks', 'hooks.json'), 'utf8')).hooks;
const guard = hooks.PreToolUse[0].hooks[0].command;
const dangerous = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf /' }, cwd: tmpdir() });

// A PATH with the basic shell tools but no node, like an IDE started from the desktop.
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'hook-launcher-'));
  const bin = join(dir, 'bin');
  const home = join(dir, 'home');
  mkdirSync(bin);
  mkdirSync(home);
  for (const tool of ['sh', 'ls', 'sort', 'tail', 'dirname']) {
    symlinkSync(execFileSync('/bin/sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).trim(), join(bin, tool));
  }
  return { dir, bin, home };
}

function install(path, script) {
  mkdirSync(dirname(path), { recursive: true });
  if (script) {
    writeFileSync(path, script);
    chmodSync(path, 0o755);
  } else {
    symlinkSync(process.execPath, path);
  }
}

function run(command, env, input = dangerous) {
  return spawnSync('/bin/sh', ['-c', command], { input, encoding: 'utf8', env: { CLAUDE_PLUGIN_ROOT: root, ...env } });
}

const denied = (result) => {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
};

const managers = {
  nvm: '.nvm/versions/node/v22.1.0/bin/node',
  fnm: '.local/share/fnm/node-versions/v22.1.0/installation/bin/node',
  volta: '.volta/bin/node',
  asdf: '.asdf/shims/node',
  mise: '.local/share/mise/shims/node',
};

for (const [name, path] of Object.entries(managers)) {
  test(`guard still runs when node only comes from ${name}`, () => {
    const { bin, home } = sandbox();
    install(join(home, path));
    denied(run(guard, { PATH: bin, HOME: home, CC_AI_STACK_NODE_DIRS: '' }));
  });
}

test('the newest nvm version wins', () => {
  const { bin, home } = sandbox();
  install(join(home, '.nvm/versions/node/v9.0.0/bin/node'), '#!/bin/sh\nexit 3\n');
  install(join(home, '.nvm/versions/node/v22.1.0/bin/node'));
  denied(run(guard, { PATH: bin, HOME: home, CC_AI_STACK_NODE_DIRS: '' }));
});

test('system directories are searched too', () => {
  const { dir, bin, home } = sandbox();
  install(join(dir, 'system', 'node'));
  denied(run(guard, { PATH: bin, HOME: home, CC_AI_STACK_NODE_DIRS: join(dir, 'system') }));
});

test('node on PATH is used first', () => {
  const { bin, home } = sandbox();
  install(join(bin, 'node'));
  install(join(home, '.volta/bin/node'), '#!/bin/sh\nexit 3\n');
  denied(run(guard, { PATH: bin, HOME: home }));
});

test('without any node the hook says what is wrong and does not block', () => {
  const { bin, home } = sandbox();
  const result = run(guard, { PATH: bin, HOME: home, CC_AI_STACK_NODE_DIRS: '' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /cc-ai-stack: node was not found.*guard did not run/s);
});

test('every hook command goes through the launcher', () => {
  const commands = Object.values(hooks).flatMap((groups) => groups.flatMap((g) => g.hooks.map((h) => h.command)));
  assert.equal(commands.length, 3);
  for (const command of commands) assert.match(command, /^sh "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/scripts\/run\.sh" [a-z-]+\.mjs$/);
});
