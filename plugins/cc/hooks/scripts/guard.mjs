#!/usr/bin/env node
// PreToolUse: stop a few catastrophic commands and keep .env files private.
import { execFileSync } from 'node:child_process';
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
    if (touchesEnvFile(item)) ask = decision('ask', 'This command reads or writes a .env file, which usually holds secrets.');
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
