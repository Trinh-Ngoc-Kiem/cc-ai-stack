import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

// Data-losing commands only ask: they are legitimate in many projects, but never silent.
describe('deleting volumes', () => {
  for (const command of [
    'docker compose down -v', 'docker compose down --volumes', 'docker-compose down -v', 'docker compose -f docker-compose.prod.yml down -v --remove-orphans',
    'docker compose --profile test down --volumes', 'docker volume rm app_db-data', 'docker volume prune', 'docker volume prune -f',
    'docker system prune --volumes', 'docker system prune -af --volumes', 'sudo docker compose down -v', 'bash -c "docker compose down -v"',
    "ssh deploy@host 'cd /srv/app && docker compose down -v'", 'cd app && docker compose down --rmi all -v',
    // Review: a remote docker host or context is where the damage is worst.
    'docker --context prod compose down -v', 'docker -c prod volume prune', 'docker -H ssh://u@prod volume rm db', 'docker --host=ssh://u@prod volume prune -f',
    'docker --context prod system prune --volumes', 'docker --config /tmp/c --context prod compose -f x.yml down --volumes',
  ]) {
    it(`asks for ${JSON.stringify(command)}`, () => assert.equal(run(command), 'ask'));
  }
  for (const command of [
    'docker compose down', 'docker compose down --remove-orphans', 'docker compose up -d', 'docker compose run --rm -v ./x:/x api ls',
    'docker run -v data:/data alpine ls', 'docker volume ls', 'docker volume inspect app_db-data', 'docker system prune -f', 'docker image prune',
    'docker --context prod compose down', 'docker -H ssh://u@prod volume ls', 'docker --context prod compose up -d',
    'docker compose logs -f', 'echo "docker compose down -v"', 'git commit -m "docker volume prune"',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }
});

describe('[C-HOOK-01] infrastructure and the cloud CLI', () => {
  for (const command of [
    'terraform destroy', 'tofu destroy', 'terraform -chdir=infra/terraform/envs/dev destroy', 'terraform destroy -auto-approve', 'terraform apply -destroy',
    'terraform apply -auto-approve', 'tofu apply --auto-approve', 'terraform -chdir=infra/terraform/envs/prod apply -auto-approve=true', 'cd infra/terraform/envs/dev && terraform apply -auto-approve',
    'aws rds delete-db-instance --db-instance-identifier app-prod --skip-final-snapshot', 'aws --region us-east-1 rds delete-db-instance --db-instance-identifier x',
    'aws --profile prod rds delete-db-snapshot --db-snapshot-identifier s', 'aws rds delete-db-cluster --db-cluster-identifier c', 'aws s3 rb s3://bucket --force', 'aws s3api delete-bucket --bucket b',
    'sudo terraform destroy', 'bash -c "terraform destroy"',
  ]) {
    it(`asks for ${JSON.stringify(command)}`, () => assert.equal(run(command), 'ask'));
  }
  for (const command of [
    'terraform plan', 'terraform -chdir=infra/terraform/envs/dev plan -out=plan.bin', 'terraform apply plan.bin', 'terraform apply', 'terraform init -backend-config="bucket=b"', 'terraform validate', 'terraform fmt -check', 'terraform output -json github_variables',
    'tofu plan', 'terraform test', 'aws ecs describe-services --cluster c --services api web', 'aws rds describe-db-snapshots', 'aws --region us-east-1 rds describe-db-instances',
    'aws s3 ls', 'aws logs tail /ecs/app/api', 'echo "terraform destroy"', 'git commit -m "terraform apply -auto-approve"', 'aws rds create-db-snapshot --db-instance-identifier x --db-snapshot-identifier y',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }
});

describe('resetting a database', () => {
  const TEST_URL = 'postgresql://app:app@localhost:5433/app_test';
  for (const command of [
    'prisma migrate reset', 'npx prisma migrate reset --force', 'pnpm exec prisma migrate reset', 'pnpm --filter api exec prisma db push --force-reset',
    'psql -c "DROP DATABASE app"', 'psql -c "drop schema public cascade"', 'psql "$DATABASE_URL" -c "TRUNCATE users"',
    'docker compose exec db psql -U app -c "DROP DATABASE app"', "psql <<'SQL'\nDROP DATABASE app;\nSQL", 'psql -d app <<EOF\ntruncate table items;\nEOF',
    'DATABASE_URL=postgresql://app:app@db.example.com:5432/app_test npx prisma migrate reset',
    'DATABASE_URL=postgresql://app:app@localhost:5432/app npx prisma migrate reset', 'sudo -u postgres psql -c "DROP DATABASE app"',
    `DATABASE_URL=${TEST_URL.replace('app_test', 'app_test_backup')} npx prisma migrate reset`, "ssh host 'psql -c \"DROP DATABASE app\"'",
    'DATABASE_URL=postgresql://app:app@localhost:5433/app_test; npx prisma migrate reset',
    // Review: a test connection must not license dropping some other database by name.
    `DATABASE_URL=${TEST_URL} psql -c "DROP DATABASE app"`, `psql ${TEST_URL} -c "drop database if exists \"shop\""`, `psql ${TEST_URL} -c "DROP DATABASE app_test; DROP DATABASE app"`,
  ]) {
    it(`asks for ${JSON.stringify(command)}`, () => assert.equal(run(command), 'ask'));
  }
  for (const command of [
    `DATABASE_URL=${TEST_URL} npx prisma migrate reset --force`, `DATABASE_URL="${TEST_URL}" pnpm exec prisma db push --force-reset`,
    'DATABASE_URL=postgresql://app:app@db-test:5432/app_test npx prisma migrate reset', 'DATABASE_URL=postgresql://app@127.0.0.1/x_test npx prisma migrate reset',
    `psql ${TEST_URL} -c "DROP SCHEMA public CASCADE"`, `env DATABASE_URL=${TEST_URL} prisma migrate reset`,
    'DATABASE_URL=postgresql://localhost/app_test npx prisma migrate reset', 'psql postgresql://localhost:5433/app_test -c "TRUNCATE items"',
    `psql ${TEST_URL} -c "DROP DATABASE app_test"`, `psql ${TEST_URL} -c "DROP DATABASE IF EXISTS app_test"`,
    'prisma migrate dev', 'prisma migrate deploy', 'npx prisma db push', 'prisma generate', 'psql -c "SELECT 1"', 'psql -c "select * from drop_log"',
    'echo "DROP DATABASE app"', 'git commit -m "prisma migrate reset"', 'pnpm test',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }

  it('reads a .sql file given with -f', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-guard-sql-'));
    after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, 'reset.sql'), 'DROP SCHEMA public CASCADE;\n');
    writeFileSync(join(dir, 'seed.sql'), 'INSERT INTO items VALUES (1);\n');
    assert.equal(run('psql -f reset.sql', { cwd: dir }), 'ask');
    assert.equal(run('psql --file=reset.sql', { cwd: dir }), 'ask');
    assert.equal(run('psql -f seed.sql', { cwd: dir }), 'allow');
    assert.equal(run('psql -f missing.sql', { cwd: dir }), 'allow');
  });

  // Review: reading /dev/zero or a FIFO would hang the hook, so only small regular files are read.
  it('never reads a device, a FIFO or a huge file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cc-guard-big-'));
    after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(join(dir, 'big.sql'), `${'-- filler\n'.repeat(60_000)}DROP SCHEMA public;\n`);
    for (const target of ['/dev/zero', '/dev/stdin', '<(echo x)']) {
      const start = performance.now();
      assert.equal(run(`psql -f ${target}`, { cwd: dir }), 'allow');
      assert.ok(performance.now() - start < 500, target);
    }
    assert.equal(run('psql -f big.sql', { cwd: dir }), 'allow');
  });
});

describe('losing uncommitted work', () => {
  for (const command of [
    'git reset --hard', 'git reset --hard HEAD~1', 'git reset --hard origin/main', 'git clean -fd', 'git clean -fdx', 'git clean -xfd', 'git clean -f',
    'git clean --force -d', 'git checkout -- .', 'git checkout .', 'git restore .', 'git restore --worktree .', 'git restore -W .', 'git restore --source=HEAD .',
    'git -C ../other reset --hard', 'sudo git reset --hard', 'bash -c "git reset --hard"', "ssh host 'cd /srv/app && git reset --hard origin/main'",
    'git add -A && git reset --hard', 'git checkout HEAD .', 'git checkout origin/main -- .', 'git checkout -f', 'git checkout --force feat/x', 'git checkout HEAD :/',
  ]) {
    it(`asks for ${JSON.stringify(command)}`, () => assert.equal(run(command), 'ask'));
  }
  for (const command of [
    'git reset --soft HEAD~1', 'git reset HEAD file.ts', 'git reset', 'git reset --mixed HEAD~1', 'git clean -n', 'git clean -nd', 'git clean -nfd', 'git clean --dry-run -fd',
    'git checkout feat/x', 'git checkout -b feat/y', 'git checkout HEAD src/a.ts', 'git checkout -- src/a.ts', 'git checkout HEAD~1 -- a.ts', 'git restore src/a.ts', 'git restore --staged .',
    'git restore -S .', 'git stash', 'git status', 'git commit -m "git reset --hard"', 'echo "git clean -fd"',
  ]) {
    it(`allows ${JSON.stringify(command)}`, () => assert.equal(run(command), 'allow'));
  }

  it('still denies a force push on main when combined with a hard reset', () => {
    assert.equal(run('git reset --hard && git push -f origin main'), 'deny');
  });
});

describe('boundaries of the data-loss rules', () => {
  it('can be turned off with the same switch', () => {
    for (const command of ['docker compose down -v', 'prisma migrate reset', 'git reset --hard']) {
      assert.equal(run(command, { env: { CC_AI_STACK_GUARD: 'off' } }), 'allow');
    }
  });
  it('explains the reason and how to turn it off', () => {
    const result = decide({ tool_name: 'Bash', tool_input: { command: 'docker compose down -v' }, cwd: project }, { env: {}, home });
    assert.match(result.permissionDecisionReason, /volume/i);
    assert.match(result.permissionDecisionReason, /CC_AI_STACK_GUARD=off/);
  });
  it('keeps the first reason when a command matches two rules', () => {
    const result = decide({ tool_name: 'Bash', tool_input: { command: 'git reset --hard && cat .env' }, cwd: project }, { env: {}, home });
    assert.equal(result.permissionDecision, 'ask');
    assert.match(result.permissionDecisionReason, /uncommitted/);
    assert.doesNotMatch(result.permissionDecisionReason, /\.env/);
  });
  it('stays fast with the new rules', () => {
    const start = performance.now();
    for (let i = 0; i < 100; i++) run('cd /tmp && docker compose up -d && psql -c "select 1" && git reset --soft HEAD~1; npx prisma migrate deploy');
    assert.ok((performance.now() - start) / 100 < 5);
  });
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
