import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decide, gitInfo } from '../scripts/guard.mjs';

const home = '/home/u';
const project = '/home/u/app';
const onBranch = (current, fallback = '') => ({ currentBranch: () => current, defaultBranch: () => fallback });

const run = (command, { cwd = project, branch = 'feat/x', info, env = {} } = {}) =>
  decide({ tool_name: 'Bash', tool_input: { command }, cwd }, { env, home, info: info ?? onBranch(branch) })
    ?.permissionDecision ?? 'allow';
const file = (tool, path) =>
  decide({ tool_name: tool, tool_input: { file_path: path }, cwd: project }, { env: {}, home })?.permissionDecision ?? 'allow';

describe('catastrophic delete', () => {
  for (const command of [
    'rm -rf /', 'rm -rf /*', 'rm -fr ~', 'rm -r ~/', 'rm -rf ~/*', 'rm -Rf $HOME', 'rm -rf "${HOME}"', 'rm --recursive /home/u',
    'sudo rm -rf --no-preserve-root /', 'sudo -u root rm -rf /', 'env X=1 command rm -rf ~', '/bin/rm -rf /',
    'bash -c "rm -rf /"', "sh -c 'cd /tmp && rm -rf ~'", 'echo hi && rm -rf ..', 'ls\nrm -rf /', 'cd ~ && rm -rf *',
    "ssh host 'rm -rf /'", '(rm -rf /)',
  ]) {
    it(`denies ${JSON.stringify(command)}`, () => assert.equal(run(command), 'deny'));
  }

  for (const cwd of [home, '/']) {
    it(`denies "rm -rf ." in ${cwd}`, () => assert.equal(run('rm -rf .', { cwd }), 'deny'));
  }

  for (const command of [
    'rm -rf node_modules', 'rm -rf ./dist', 'rm -rf /tmp/x', 'rm -rf /tmp/*', 'rm -rf .', 'rm -rf ~/app/dist', 'rm /',
    'rm -f ~', 'echo "rm -rf /"', 'git commit -m "never run rm -rf /"', '# rm -rf /', "cat > notes.md <<'EOF'\nrm -rf /\nEOF",
    'cd /tmp/build && rm -rf *', 'n=$((x<<1))\nls', "ssh host 'rm -rf *'", 'rm -rf "$BUILD_DIR"',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }

  it('does not judge relative targets after an unknown cd', () => {
    assert.equal(run('cd "$DIR" && rm -rf *', { cwd: home }), 'allow');
  });
});

describe('force push to the main branch', () => {
  for (const command of [
    'git push --force origin main', 'git push -f origin master', 'git push origin main --force-with-lease',
    'git push origin +main', 'git push origin +feat/x:refs/heads/main', 'git push -uf origin HEAD:main',
    'git -C ../other push -f origin main', 'sudo git push --force-with-lease=main origin main', 'bash -c "git push -f origin main"',
    'git push --force --all', 'git checkout main && git push -f', 'git checkout -- src/a.ts && git push -f origin main',
  ]) {
    it(`denies ${JSON.stringify(command)}`, () => assert.equal(run(command), 'deny'));
  }

  for (const command of ['git push -f', 'git push --force-with-lease', 'git push -f origin', 'git push -f origin HEAD']) {
    it(`denies ${JSON.stringify(command)} while on main`, () => assert.equal(run(command, { branch: 'main' }), 'deny'));
    it(`allows ${JSON.stringify(command)} on a feature branch`, () => assert.equal(run(command), 'allow'));
  }

  it('does not mistake file names after "--" for a branch', () => {
    assert.equal(run('git checkout -- src/a.ts && git push -f', { branch: 'main' }), 'deny');
    assert.equal(run('git checkout HEAD~1 -- a && git push --force-with-lease', { branch: 'main' }), 'deny');
    assert.equal(run('git checkout main -- src/a.ts && git push -f', { branch: 'feat/x' }), 'allow');
    assert.equal(run('git switch feat/y -- && git push -f', { branch: 'main' }), 'allow');
  });

  it('protects the remote default branch', () => {
    assert.equal(run('git push -f origin develop', { info: onBranch('feat/x', 'develop') }), 'deny');
    assert.equal(run('git push -f origin develop'), 'allow');
  });

  for (const command of [
    'git push origin main', 'git push', 'git push --force-with-lease origin feat/x', 'git push -f origin main-backup',
    'git push --follow-tags origin main', 'git commit -m "git push -f origin main"', 'git switch feat/y && git push -f',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }

  it('reads the current branch from the repository', () => {
    const repo = mkdtempSync(join(tmpdir(), 'cc-guard-'));
    after(() => rmSync(repo, { recursive: true, force: true }));
    execFileSync('git', ['init', '-q', '-b', 'main', repo]);
    assert.equal(run('git push -f', { cwd: repo, info: gitInfo }), 'deny');
    assert.equal(gitInfo.defaultBranch(repo), '');
  });
});

describe('.env through file tools', () => {
  for (const tool of ['Read', 'Edit', 'Write', 'MultiEdit']) {
    it(`denies ${tool} of .env`, () => assert.equal(file(tool, '/home/u/app/.env'), 'deny'));
  }
  for (const path of ['.env.local', 'apps/api/.env.production']) {
    it(`denies ${path}`, () => assert.equal(file('Read', path), 'deny'));
  }
  for (const path of ['.env.example', '.env.sample', '.env.template', '.env.dist', '.env.local.example', 'src/env.ts', 'app.env.ts', '.envrc']) {
    it(`allows ${path}`, () => assert.equal(file('Read', path), 'allow'));
  }
  it('checks notebook paths', () => {
    const result = decide({ tool_name: 'NotebookEdit', tool_input: { notebook_path: '/x/.env' } }, { env: {} });
    assert.equal(result.permissionDecision, 'deny');
  });
});

describe('.env through Bash', () => {
  for (const command of [
    'cat .env', 'less apps/api/.env.local', 'head -n 5 ".env"', 'tail .env', 'grep SECRET .env', 'grep -e SECRET .env',
    "sed -n '1p' .env", "awk '{print}' .env", 'cp .env.example .env', 'mv .env /tmp/x', 'echo A=1 > .env', 'echo A=1 >> .env',
    'echo A=1 2>>.env', 'wc -l < .env', 'source .env', '. ./.env', 'cat .env*', 'echo x | tee .env', "ssh host 'cat /srv/app/.env'",
  ]) {
    it(`asks for ${JSON.stringify(command)}`, () => assert.equal(run(command), 'ask'));
  }
  for (const command of [
    'cat .env.example', 'cp .env.example .env.sample', 'echo ".env"', 'echo .env >> .gitignore', 'grep ".env" .gitignore',
    'grep -e .env README.md', 'ls -a', 'git add .env.example', 'cat src/env.ts', 'npm test 2>&1', 'cat <<< ".env"',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }
  it('prefers deny over ask', () => assert.equal(run('cat .env && rm -rf /'), 'deny'));
});

describe('switches and bad input', () => {
  it('can be turned off', () => assert.equal(run('rm -rf /', { env: { CC_AI_STACK_GUARD: 'off' } }), 'allow'));
  it('ignores other tools and missing commands', () => {
    assert.equal(decide({ tool_name: 'Grep', tool_input: {} }, { env: {} }), undefined);
    assert.equal(decide({ tool_name: 'Bash' }, { env: {} }), undefined);
  });

  const script = fileURLToPath(new URL('../scripts/guard.mjs', import.meta.url));
  const spawn = (input) => spawnSync(process.execPath, [script], { input, encoding: 'utf8', env: { ...process.env, CC_AI_STACK_GUARD: '' } });

  it('answers with the hook JSON', () => {
    const result = spawn(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf /' }, cwd: '/tmp' }));
    assert.equal(result.status, 0);
    const output = JSON.parse(result.stdout).hookSpecificOutput;
    assert.equal(output.hookEventName, 'PreToolUse');
    assert.equal(output.permissionDecision, 'deny');
    assert.match(output.permissionDecisionReason, /CC_AI_STACK_GUARD=off/);
  });

  it('stays silent on allowed commands and broken input', () => {
    for (const input of [JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }), '{', '']) {
      const result = spawn(input);
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
    }
  });

  it('answers quickly', () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) run('cd /tmp && cat a | grep b > c; git status');
    assert.ok((performance.now() - start) / 100 < 5);
  });
});
