#!/usr/bin/env node
// PreToolUse: stop a few catastrophic commands, ask before commands that destroy data, and keep .env files private.
import { execFileSync } from 'node:child_process';
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, resolve } from 'node:path';
import { runHook } from './lib/hook.mjs';
import { commands } from './lib/shell.mjs';

const OFF_HINT = 'Set CC_AI_STACK_GUARD=off to disable this check.';
const SAFE_ENV_SUFFIX = /\.(example|sample|template|dist)$/;
const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
// Commands whose first plain argument is a pattern or script rather than a file.
const SCRIPT_FIRST = new Set(['grep', 'sed', 'awk']);
const ENV_COMMANDS = new Set(['cat', 'less', 'head', 'tail', 'cp', 'mv', 'tee', 'source', '.', ...SCRIPT_FIRST]);
const GIT_OPTIONS_WITH_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
const PUSH_OPTIONS_WITH_VALUE = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);

const isEnvFile = (path) => {
  const name = basename(path);
  return /^\.env($|[.*?])/.test(name) && !SAFE_ENV_SUFFIX.test(name);
};

const expandHome = (path, home) => path.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, () => home);

function catastrophicTarget({ args }, cwd, home) {
  const options = args.filter((a) => a.startsWith('-'));
  if (!options.some((a) => a === '--recursive' || /^-[a-zA-Z]*[rR]/.test(a))) return undefined;
  return args
    .filter((a) => !a.startsWith('-'))
    .find((target) => {
      const path = expandHome(target, home).replace(/(^|\/)(\.?\*)$/, '$1.');
      if (path.includes('$') || (cwd === null && !path.startsWith('/'))) return false;
      const full = resolve(cwd ?? '/', path);
      return full === '/' || full === resolve(home);
    });
}

function git(dir, args) {
  try {
    return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim();
  } catch {
    return '';
  }
}

export const gitInfo = {
  currentBranch: (dir) => git(dir, ['branch', '--show-current']),
  defaultBranch: (dir) => git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).replace(/^origin\//, ''),
};

function parseGit({ args }) {
  let i = 0;
  let dir;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C') dir = args[i + 1];
    i += GIT_OPTIONS_WITH_VALUE.has(args[i]) ? 2 : 1;
  }
  return { subcommand: args[i], rest: args.slice(i + 1), dir };
}

function forcedProtectedBranch(rest, branches) {
  const options = [];
  const positionals = [];
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('-')) positionals.push(rest[i]);
    else {
      options.push(rest[i]);
      if (PUSH_OPTIONS_WITH_VALUE.has(rest[i])) i++;
    }
  }
  const force = options.some((o) => o === '--force' || o.startsWith('--force-with-lease') || /^-[a-zA-Z]*f/.test(o));
  const refspecs = positionals.slice(1);
  if (!force && !refspecs.some((r) => r.startsWith('+'))) return undefined;

  const protectedBranches = new Set(['main', 'master', branches.default()].filter(Boolean));
  if (options.includes('--all') || options.includes('--mirror')) return [...protectedBranches][0];
  const destinations = refspecs
    .filter((r) => force || r.startsWith('+'))
    .map((r) => r.replace(/^\+/, ''))
    .map((r) => (r.includes(':') ? r.slice(r.indexOf(':') + 1) : r))
    .map((r) => (r === 'HEAD' ? branches.current() : r.replace(/^refs\/heads\//, '')));
  if (!refspecs.length) destinations.push(branches.current());
  return destinations.find((d) => protectedBranches.has(d));
}

function touchesEnvFile({ name, args, redirects }) {
  if (redirects.some(isEnvFile)) return true;
  if (!ENV_COMMANDS.has(name)) return false;
  const explicitScript = args.some((a) => /^-[a-zA-Z]*[ef]$/.test(a) || /^--(regexp|expression|file)/.test(a));
  // The value of -e is a pattern, not a file.
  const files = args.filter((a, i) => !a.startsWith('-') && !(name === 'grep' && args[i - 1] === '-e'));
  return (SCRIPT_FIRST.has(name) && !explicitScript ? files.slice(1) : files).some(isEnvFile);
}

const hasSequence = (words, sequence) => words.some((_, i) => sequence.every((word, j) => words[i + j] === word));
const positionals = (args) => args.filter((a) => !a.startsWith('-'));

// Global docker options that take a value; without skipping it, "docker --context prod volume rm" reads "prod" as the subcommand.
const DOCKER_OPTIONS_WITH_VALUE = new Set(['--context', '-c', '--host', '-H', '--config', '--log-level', '-l', '--tlscacert', '--tlscert', '--tlskey']);
function dockerArgs(args) {
  const kept = [];
  for (let i = 0; i < args.length; i++) {
    kept.push(args[i]);
    if (DOCKER_OPTIONS_WITH_VALUE.has(args[i])) i++;
  }
  return kept;
}

// "docker compose down -v" and friends delete the database volume together with the data.
function volumeLoss({ name, args: rawArgs }) {
  if (name !== 'docker' && name !== 'docker-compose') return undefined;
  const args = dockerArgs(rawArgs);
  const words = positionals(args);
  const compose = name === 'docker-compose' || words[0] === 'compose';
  const flags = args.filter((a) => a.startsWith('-'));
  if (compose && words.includes('down') && flags.some((a) => a === '--volumes' || /^-[a-zA-Z]*v[a-zA-Z]*$/.test(a))) {
    return 'This removes the volumes of the compose project, which deletes database data.';
  }
  if (name === 'docker' && words[0] === 'volume' && (words[1] === 'rm' || words[1] === 'prune')) {
    return `"docker volume ${words[1]}" deletes volumes, which may hold database data.`;
  }
  if (name === 'docker' && hasSequence(words, ['system', 'prune']) && flags.includes('--volumes')) {
    return '"docker system prune --volumes" deletes every unused volume.';
  }
  return undefined;
}

// Infrastructure as code and the cloud CLI: a destroy, an apply nobody read, or a deleted database cannot be undone.
const AWS_OPTIONS_WITH_VALUE = new Set(['--region', '--profile', '--endpoint-url', '--output', '--query', '--color', '--ca-bundle', '--cli-read-timeout', '--cli-connect-timeout']);
const AWS_DELETIONS = new Set(['rds delete-db-instance', 'rds delete-db-cluster', 'rds delete-db-snapshot', 'rds delete-db-cluster-snapshot', 's3 rb', 's3api delete-bucket']);
function infrastructureLoss({ name, args }) {
  if (name === 'terraform' || name === 'tofu') {
    const words = positionals(args);
    const flags = args.filter((a) => a.startsWith('-'));
    if (words[0] === 'destroy' || (words[0] === 'apply' && flags.some((a) => a === '-destroy' || a === '--destroy'))) {
      return `"${name} destroy" deletes the infrastructure, the database included.`;
    }
    if (words[0] === 'apply' && flags.some((a) => /^--?auto-approve(=true)?$/.test(a))) {
      return `"${name} apply -auto-approve" applies a plan nobody read; a change can replace the database.`;
    }
  }
  if (name === 'aws') {
    const kept = [];
    for (let i = 0; i < args.length; i++) {
      if (AWS_OPTIONS_WITH_VALUE.has(args[i])) i++;
      else kept.push(args[i]);
    }
    const [service, operation] = positionals(kept);
    if (AWS_DELETIONS.has(`${service} ${operation}`)) return `"aws ${service} ${operation}" deletes data that may not be recoverable.`;
  }
  return undefined;
}

// A database whose name ends in _test on this machine or the test container is meant to be wiped.
const TEST_DATABASE = /^postgres(?:ql)?:\/\/(?:[^/\s]*@)?(?:localhost|127\.0\.0\.1|db-test)(?::\d+)?\/\w+_test(?:\?\S*)?$/;
const isTestDatabase = ({ args, env }) =>
  [...args, ...env.map((e) => e.slice(e.indexOf('=') + 1))].some((value) => TEST_DATABASE.test(value));

const DESTRUCTIVE_SQL = /\b(?:drop\s+(?:database|schema)|truncate)\b/i;

const MAX_SQL_BYTES = 200_000;

// Reads only a small regular file: a device or FIFO (psql -f /dev/zero) would hang the hook.
function readSmallFile(path) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_SQL_BYTES) return '';
    const buffer = Buffer.alloc(stat.size);
    readSync(fd, buffer, 0, stat.size, 0);
    return buffer.toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function sqlFile(args, cwd) {
  const i = args.findIndex((a) => a === '-f' || a === '--file' || a.startsWith('--file=') || /^-f\S/.test(a));
  if (i === -1 || cwd === null) return '';
  const path = args[i] === '-f' || args[i] === '--file' ? args[i + 1] : args[i].replace(/^(--file=|-f)/, '');
  return path ? readSmallFile(resolve(cwd, path)) : '';
}

// Names a database to drop: a connection to a test database does not license dropping another one.
const DROPPED_DATABASE = /\bdrop\s+database\s+(?:if\s+exists\s+)?["`]?(\w+)/gi;
const dropsOtherDatabase = (sql) => [...sql.matchAll(DROPPED_DATABASE)].some((match) => !match[1].endsWith('_test'));

function databaseReset(item, source, cwd) {
  const { name, args } = item;
  const testDatabase = isTestDatabase(item);
  if ((name === 'prisma' || args.includes('prisma')) && (hasSequence(args, ['migrate', 'reset']) || (hasSequence(args, ['db', 'push']) && args.includes('--force-reset')))) {
    return testDatabase ? undefined : 'This resets the database and deletes its data.';
  }
  if (name === 'psql' || args.includes('psql')) {
    // Heredoc bodies are not in the parsed words, so the whole command line is searched too.
    // A harmless command followed by an unrelated "truncate" in the same line asks needlessly; that is the accepted cost.
    const sql = `${source}\n${sqlFile(args, cwd)}`;
    if (!DESTRUCTIVE_SQL.test(sql)) return undefined;
    if (!testDatabase || dropsOtherDatabase(sql)) return 'This SQL drops a database or schema, or truncates a table.';
  }
  return undefined;
}

// Uncommitted changes and untracked files cannot be recovered after these.
function gitWorkLoss(subcommand, rest) {
  const flags = rest.filter((a) => a.startsWith('-'));
  const paths = rest.filter((a) => !a.startsWith('-'));
  const wholeTree = (list) => list.some((p) => p === '.' || p === ':/');
  if (subcommand === 'reset' && flags.includes('--hard')) return '"git reset --hard" discards all uncommitted changes.';
  if (subcommand === 'clean') {
    const dryRun = flags.some((a) => a === '--dry-run' || /^-[a-zA-Z]*n/.test(a));
    const force = flags.some((a) => a === '--force' || /^-[a-zA-Z]*f/.test(a));
    if (force && !dryRun) return '"git clean" with force deletes untracked files for good.';
  }
  const worktree = !flags.some((a) => a === '--staged' || /^-[a-zA-Z]*S/.test(a)) || flags.some((a) => a === '--worktree' || /^-[a-zA-Z]*W/.test(a));
  if (subcommand === 'checkout') {
    // "checkout -f" throws local changes away; "checkout <rev> ." and "checkout -- ." restore the whole tree.
    if (flags.some((a) => a === '--force' || /^-[a-zA-Z]*f/.test(a))) return '"git checkout --force" discards uncommitted changes.';
    const dashes = rest.indexOf('--');
    const targets = dashes === -1 ? paths.slice(-1) : rest.slice(dashes + 1);
    if ((dashes !== -1 || paths.length) && wholeTree(targets)) return 'This discards every uncommitted change in the working tree.';
  }
  if (subcommand === 'restore' && worktree && wholeTree(paths)) return 'This discards every uncommitted change in the working tree.';
  return undefined;
}

function checkCommand(command, { cwd, home, info }) {
  let dir = cwd;
  let branch;
  let ask;
  for (const item of commands(command)) {
    const here = item.remote ? null : dir;
    if (item.name === 'cd' && !item.remote) {
      const target = expandHome(item.args[0] ?? home, home);
      dir = target.includes('$') || target === '-' || (dir === null && !target.startsWith('/')) ? null : resolve(dir ?? '/', target);
    } else if (item.name === 'rm') {
      const target = catastrophicTarget(item, here, home);
      if (target) return deny(`"rm -r ${target}" would delete the root or home directory.`);
    } else if (item.name === 'git') {
      const { subcommand, rest, dir: gitDir } = parseGit(item);
      const repo = here === null ? null : resolve(here, gitDir ?? '.');
      const lost = gitWorkLoss(subcommand, rest);
      if (lost) ask ??= decision('ask', lost);
      if (subcommand === 'switch' || subcommand === 'checkout') {
        // After "--" come file names, and "checkout <rev> -- file" does not change the branch.
        const dashes = rest.indexOf('--');
        if (subcommand === 'switch' || dashes === -1) branch = rest.slice(0, dashes === -1 ? undefined : dashes).filter((a) => !a.startsWith('-')).at(0) ?? branch;
      } else if (subcommand === 'push') {
        const target = forcedProtectedBranch(rest, {
          current: () => (item.remote ? '' : (branch ?? (repo ? info.currentBranch(repo) : ''))),
          default: () => (repo ? info.defaultBranch(repo) : ''),
        });
        if (target) return deny(`Force push to "${target}" rewrites the shared main branch.`);
      }
    }
    const loss = volumeLoss(item) ?? databaseReset(item, command, here) ?? infrastructureLoss(item);
    if (loss) ask ??= decision('ask', loss);
    if (touchesEnvFile(item)) ask ??= decision('ask', 'This command reads or writes a .env file, which usually holds secrets.');
  }
  return ask;
}

const decision = (permissionDecision, reason) => ({ permissionDecision, permissionDecisionReason: `cc guard: ${reason} ${OFF_HINT}` });
const deny = (reason) => decision('deny', reason);

/** Returns { permissionDecision, permissionDecisionReason } or undefined to stay out of the way. */
export function decide(input, { env = process.env, home = homedir(), info = gitInfo } = {}) {
  if (env.CC_AI_STACK_GUARD === 'off') return undefined;
  const { tool_name: tool, tool_input: params = {}, cwd = process.cwd() } = input;
  if (FILE_TOOLS.has(tool)) {
    const path = params.file_path ?? params.notebook_path ?? '';
    return isEnvFile(path) ? deny(`"${basename(path)}" usually holds secrets; use .env.example instead.`) : undefined;
  }
  if (tool !== 'Bash' || typeof params.command !== 'string') return undefined;
  return checkCommand(params.command, { cwd, home, info });
}

await runHook(import.meta.url, (input) => {
  const result = decide(input);
  return result && JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...result } });
});
