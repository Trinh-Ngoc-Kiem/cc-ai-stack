import { chmodSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirm } from '@clack/prompts';
import { parse } from 'yaml';
import { add, type AddOptions } from '../../src/commands/add';
import { adopt } from '../../src/commands/adopt';
import { remove } from '../../src/commands/remove';
import { update } from '../../src/commands/update';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { listFiles } from '../../src/scaffold/overlay';
import * as plan from '../../src/scaffold/plan';
import type { Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';
import { fakeGenerate } from './render-matrix';
import { asOlder, commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';

vi.mock('@clack/prompts', async (original) => ({ ...(await original()), confirm: vi.fn() }));
vi.mock('../../src/scaffold/plan', { spy: true });

const APP = 'apps/api/src/observability.module.ts';
const preset = (name = 'nest-next-pg', change: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' }) as Manifest;
  change(manifest);
  return manifest;
};

let output: string[];

beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(String(line)));
  for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const run = (root: string, module?: string, id?: string, options: AddOptions = {}, generate: Generate = fakeGenerate) =>
  add({ dir: root, lang: 'en', yes: true, module, id, ...options }, generate);
const text = () => output.join('\n');
const status = (root: string) => git(root, 'status', '--porcelain', '--untracked-files=all');
const files = (root: string) => listFiles(root).filter((path) => !path.startsWith('.claude-stack/')).sort();
const content = (root: string, path: string) => (path.endsWith('.json') ? JSON.parse(read(root, path)) : read(root, path));
const manifestOf = (root: string) => parse(read(root, '.claude-stack/project.yaml'));

/** Everything but managed.json is the same as in a project scaffolded with this manifest. */
async function expectScaffolded(root: string, manifest: Manifest): Promise<void> {
  const fresh = await project({ manifest });
  expect(files(root)).toEqual(files(fresh));
  for (const path of files(fresh)) expect({ path, content: content(root, path) }).toEqual({ path, content: content(fresh, path) });
  expect(manifestOf(root)).toEqual(manifestOf(fresh));
  const recorded = (dir: string) =>
    Object.entries(managedOf(dir).files as Record<string, string>)
      .filter(([path]) => !path.endsWith('package.json') && path !== '.claude-stack/project.yaml')
      .sort();
  expect(recorded(root)).toEqual(recorded(fresh));
}

describe('cc-ai-stack add sentry', () => {
  it.each(['nest-next-pg', 'nest-react-pg', 'nest-vue-pg', 'nest-nuxt-pg', 'fastapi-next-pg', 'spring-next-pg', 'gin-next-pg', 'nest-next-expo-pg'])(
    '[C-ADD-01] gives %s the files of a scaffold with Sentry',
    async (name) => {
      const root = await project({ manifest: preset(name) });
      expect(await run(root, 'sentry')).toBe(0);
      expect(git(root, 'branch', '--show-current').trim()).toBe('chore/cc-ai-stack-add-sentry');
      expect(status(root)).not.toBe('');
      await expectScaffolded(root, preset(name, (m) => void (m.infra.observability = 'sentry')));
      expect(text()).toContain('pnpm install');
      expect(text()).toContain('SENTRY_DSN');
      if (name.startsWith('fastapi')) expect(text()).toContain('uv lock --directory api');
      if (name.startsWith('gin')) expect(text()).toContain('go -C api mod tidy');
    },
  );

  it('[C-ADD-02] merges into a file the user changed', async () => {
    const root = await project();
    write(root, APP, `${read(root, APP)}// mine\n`);
    write(root, 'apps/api/src/app.module.ts', `${read(root, 'apps/api/src/app.module.ts')}// mine too\n`);
    commit(root);
    expect(await run(root, 'sentry')).toBe(0);
    expect(read(root, APP)).toContain('// mine');
    expect(read(root, APP)).toContain('Sentry');
    expect(read(root, `.claude-stack/base/${APP}`)).not.toContain('// mine');
    // A file the module does not change is not touched at all.
    expect(read(root, 'apps/api/src/app.module.ts')).toMatch(/\/\/ mine too\n$/);
  });

  it('exits 2 with markers where the user changed the same lines', async () => {
    const root = await project();
    write(root, APP, read(root, APP).replace('@Module({', '@Module({ // mine').replace(/^import .*$/m, '$& // mine'));
    commit(root);
    expect(await run(root, 'sentry')).toBe(2);
    expect(read(root, APP)).toMatch(/^<<<<<<< yours$/m);
    expect(text()).toContain(APP);
    // The next command stops until the markers are gone.
    await expect(update({ dir: root, lang: 'en', yes: true })).rejects.toThrow(APP);
  });

  it('keeps the comments of the manifest and an edit of the user in it', async () => {
    const root = await project();
    write(root, '.claude-stack/project.yaml', `# kept\n${read(root, '.claude-stack/project.yaml')}`);
    commit(root);
    const recorded = managedOf(root).files['.claude-stack/project.yaml'];
    await run(root, 'sentry');
    expect(read(root, '.claude-stack/project.yaml')).toContain('# kept');
    expect(manifestOf(root).infra.observability).toBe('sentry');
    expect(managedOf(root).files['.claude-stack/project.yaml']).toBe(recorded);
  });

  it('[C-ADD-08] does not overwrite a package.json entry of the user', async () => {
    const root = await project();
    const path = 'apps/api/package.json';
    const data = JSON.parse(read(root, path));
    data.dependencies['@sentry/nestjs'] = '1.0.0';
    write(root, path, `${JSON.stringify(data, null, 2)}\n`);
    commit(root);
    expect(await run(root, 'sentry')).toBe(0);
    expect(content(root, path).dependencies['@sentry/nestjs']).toBe('1.0.0');
    expect(content(root, 'apps/web/package.json').dependencies['@sentry/nextjs']).toBeDefined();
    expect(text()).toContain('dependencies.@sentry/nestjs');
  });

  it('keeps CRLF in package.json and reports a missing one', async () => {
    const root = await project();
    write(root, 'apps/api/package.json', read(root, 'apps/api/package.json').replaceAll('\n', '\r\n'));
    rmSync(join(root, 'apps/web/package.json'));
    commit(root);
    expect(await run(root, 'sentry')).toBe(0);
    expect(read(root, 'apps/api/package.json')).toContain('\r\n  "dependencies"');
    expect(text()).toContain('apps/web/package.json does not exist');
  });

  it('names the file when a package.json is not JSON', async () => {
    const root = await project();
    write(root, 'apps/api/package.json', '{');
    commit(root);
    await expect(run(root, 'sentry')).rejects.toThrow('apps/api/package.json');
  });

  it('advises update only when a file the module changes is behind this version', async () => {
    const root = await project();
    asOlder(root, 'apps/api/src/app.module.ts', (c) => c);
    commit(root);
    await run(root, 'sentry', undefined, { dryRun: true });
    expect(text()).not.toContain('older version');
    asOlder(root, '.env.example', (c) => `# old\n${c}`);
    commit(root);
    await run(root, 'sentry', undefined, { dryRun: true });
    expect(text()).toContain('older version');
  });

  it('leaves the recorded version to update, so its notes and advice still show', async () => {
    const root = await project();
    asOlder(root, '.env.example', (c) => `# old\n${c}`);
    commit(root);
    expect(await run(root, 'agent', 'codex')).toBe(0);
    expect(managedOf(root).generator).toEqual({ version: '0.9.0' });
  });

  it('writes the manifest last, so a failed run is not reported as enabled', async () => {
    const root = await project();
    chmodSync(join(root, 'docker-compose.yml'), 0o444);
    await expect(run(root, 'sentry')).rejects.toThrow('EACCES');
    expect(manifestOf(root).infra.observability).toBe('none');
  });

  it('does not recreate a file the user deleted', async () => {
    const root = await project();
    rmSync(join(root, APP));
    commit(root);
    expect(await run(root, 'sentry')).toBe(0);
    expect(has(root, APP)).toBe(false);
    expect(text()).toContain(`${APP}  (you deleted it`);
  });

  it('puts the new version in pending when a tracked file has no base', async () => {
    const root = await project();
    asOlder(root, '.env.example', (c) => `${c}# old\n`);
    write(root, '.env.example', 'MINE=1\n');
    commit(root);
    // The older content was never committed.
    expect(await run(root, 'sentry')).toBe(0);
    expect(read(root, '.env.example')).toBe('MINE=1\n');
    expect(read(root, '.claude-stack/pending/.env.example')).toContain('SENTRY_DSN');
    expect(text()).toContain('older version');
  });

  it('[C-ADD-01] merges a tracked file of an older version from what was written, keeping its newer fixes', async () => {
    const root = await project();
    const latest = read(root, '.env.example');
    asOlder(root, '.env.example', (c) => c.replace(/^.*\n/, '# older first line\n'));
    commit(root);
    write(root, '.env.example', read(root, '.env.example').replace(/^(.*\n.*\n)/, '$1MINE=1\n'));
    commit(root);
    expect(await run(root, 'sentry')).toBe(0);
    expect(read(root, '.env.example')).toContain(latest.split('\n')[0]);
    expect(read(root, '.env.example')).toContain('MINE=1');
    expect(read(root, '.env.example')).toContain('SENTRY_DSN');
  });

  it('[C-ADD-03] does nothing when it is already enabled', async () => {
    const root = await project({ manifest: preset('nest-next-pg', (m) => void (m.infra.observability = 'sentry')) });
    expect(await run(root, 'sentry')).toBe(0);
    expect(text()).toContain('already enabled');
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
  });

  it('refuses another observability tool, a stack without a pack and a project without code', async () => {
    const other = await project();
    write(other, '.claude-stack/project.yaml', read(other, '.claude-stack/project.yaml').replace('observability: none', 'observability: datadog'));
    commit(other);
    await expect(run(other, 'sentry')).rejects.toThrow('infra.observability is already');

    const untested = await project();
    write(untested, '.claude-stack/project.yaml', read(untested, '.claude-stack/project.yaml').replace('framework: nextjs', 'framework: angular'));
    commit(untested);
    await expect(run(untested, 'sentry')).rejects.toThrow('No tested stack pack');

    await expect(run(await project({ code: false }), 'sentry')).rejects.toThrow('scaffold');
  });

  it('[C-UPD-09] --dry-run writes nothing', async () => {
    const root = await project();
    expect(await run(root, 'sentry', undefined, { dryRun: true, yes: false })).toBe(0);
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
    expect(text()).toContain('+ apps/api/src/instrument.ts');
  });

  it('stops on a dirty tree and without a terminal to ask', async () => {
    const root = await project();
    await expect(run(root, 'sentry', undefined, { yes: false })).rejects.toThrow('--yes');
    write(root, 'new.txt', 'x');
    await expect(run(root, 'sentry')).rejects.toThrow('uncommitted');
  });

  it('writes nothing when the answer is no', async () => {
    const root = await project();
    const tty = [process.stdin.isTTY, process.stdout.isTTY];
    process.stdin.isTTY = process.stdout.isTTY = true;
    vi.mocked(confirm).mockResolvedValue(false);
    try {
      expect(await run(root, 'sentry', undefined, { yes: false })).toBe(1);
    } finally {
      [process.stdin.isTTY, process.stdout.isTTY] = tty as [boolean, boolean];
    }
    expect(status(root)).toBe('');
  });

  it('[C-UPD-13] can be removed again', async () => {
    const root = await project();
    await run(root, 'sentry');
    commit(root);
    expect(await remove({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(has(root, 'apps/api/src/instrument.ts')).toBe(false);
  });
});

describe('cc-ai-stack add mobile expo', () => {
  it.each([
    ['nest-next-pg', false],
    ['fastapi-next-pg', false],
    ['spring-next-pg', false],
    ['spring-next-pg', true],
    ['gin-next-pg', false],
    ['gin-next-pg', true],
    ['nest-vue-pg', true],
  ])('[C-ADD-04] gives %s (Sentry: %s) the files of a scaffold with Expo', async (name, sentry) => {
    const observe = (m: Manifest) => void (m.infra.observability = sentry ? 'sentry' : 'none');
    const root = await project({ manifest: preset(name, observe) });
    expect(await run(root, 'mobile', 'expo')).toBe(0);
    await expectScaffolded(root, preset(name, (m) => {
      observe(m);
      m.mobile = 'expo';
    }));
    expect(text()).toContain('CORS_ORIGINS');
    expect(text().includes('EXPO_PUBLIC_SENTRY_DSN')).toBe(sentry);
  });

  it('works after add sentry', async () => {
    const root = await project();
    await run(root, 'sentry');
    commit(root);
    expect(await run(root, 'mobile', 'expo', { noBranch: true })).toBe(0);
    await expectScaffolded(root, preset('nest-next-pg', (m) => {
      m.infra.observability = 'sentry';
      m.mobile = 'expo';
    }));
  });

  it('[C-ADD-05] refuses an apps/mobile of the user, and reports it as enabled once added', async () => {
    const root = await project();
    write(root, 'apps/mobile/index.ts', '');
    commit(root);
    await expect(run(root, 'mobile', 'expo')).rejects.toThrow('apps/mobile already exists');

    const added = await project();
    await run(added, 'mobile', 'expo');
    commit(added);
    expect(await run(added, 'mobile', 'expo')).toBe(0);
    expect(text()).toContain('already enabled');
  });

  it('leaves the project as it was when the generator fails', async () => {
    const root = await project();
    await expect(run(root, 'mobile', 'expo', {}, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
  });

  it('does not run the generator in a dry run, and checks the Node version before a real one', async () => {
    const root = await project();
    const generate = vi.fn(fakeGenerate);
    vi.mocked(plan.nodeSatisfies).mockReturnValue(false);
    expect(await run(root, 'mobile', 'expo', { dryRun: true }, generate)).toBe(0);
    expect(text()).toContain('+ apps/mobile/');
    await expect(run(root, 'mobile', 'expo', {}, generate)).rejects.toThrow('too old');
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('cc-ai-stack add agent', () => {
  it('[C-ADD-06] creates AGENTS.md in a project of init, and remove takes it away', async () => {
    const root = await project();
    expect(await run(root, 'agent', 'codex')).toBe(0);
    await expectScaffolded(root, preset('nest-next-pg', (m) => void (m.ai.agents = ['claude-code', 'codex'])));
    commit(root);
    await remove({ dir: root, lang: 'en', yes: true });
    expect(has(root, 'AGENTS.md')).toBe(false);
  });

  it('[C-ADD-06] adds a marked block in an adopted project', async () => {
    const root = await adopted();
    expect(await run(root, 'agent', 'codex')).toBe(0);
    expect(read(root, 'AGENTS.md')).toContain('# Their rules');
    expect(read(root, 'AGENTS.md')).toContain('<!-- cc-ai-stack:begin');
    expect(manifestOf(root).ai.agents).toContain('codex');
    expect(read(root, 'CLAUDE.md')).toContain('<!-- cc-ai-stack:begin');
    commit(root);
    await remove({ dir: root, lang: 'en', yes: true });
    expect(read(root, 'AGENTS.md')).toBe('# Their rules\n');
  });

  it('says nothing when a second agent uses the block that is already there', async () => {
    const root = await adopted();
    await run(root, 'agent', 'codex');
    commit(root);
    output = [];
    expect(await run(root, 'agent', 'cursor', { noBranch: true })).toBe(0);
    expect(text()).not.toContain('! ');
  });

  it('keeps an edited AGENTS.md block and says so', async () => {
    const root = await adopted();
    await run(root, 'agent', 'codex');
    write(root, 'AGENTS.md', read(root, 'AGENTS.md').replace('## AI workflow', '## Mine'));
    commit(root);
    output = [];
    expect(await run(root, 'agent', 'cursor', { noBranch: true })).toBe(0);
    expect(read(root, 'AGENTS.md')).toContain('## Mine');
    expect(text()).toContain('AGENTS.md was edited');
  });

  it('says when the AGENTS.md block cannot be written', async () => {
    const root = await adopted();
    rmSync(join(root, 'AGENTS.md'));
    write(root, 'RULES.md', '# Their rules\n');
    symlinkSync('RULES.md', join(root, 'AGENTS.md'));
    commit(root);
    expect(await run(root, 'agent', 'codex')).toBe(0);
    expect(text()).toContain('AGENTS.md is a symlink');
    expect(read(root, 'RULES.md')).toBe('# Their rules\n');
  });

  it('refuses a project without a manifest', async () => {
    const root = await adopted('0');
    await expect(run(root, 'agent', 'codex')).rejects.toThrow('project.yaml');
  });
});

describe('cc-ai-stack add dependency-bot', () => {
  it.each(['renovate', 'dependabot'])('writes the %s config', async (bot) => {
    const root = await project();
    expect(await run(root, 'dependency-bot', bot)).toBe(0);
    await expectScaffolded(root, preset('nest-next-pg', (m) => void (m.workflow.dependencyBot = bot as 'renovate')));
  });

  it('leaves a config of an adopted project alone', async () => {
    const root = await adopted();
    write(root, 'renovate.json', '{}\n');
    commit(root);
    expect(await run(root, 'dependency-bot', 'renovate')).toBe(0);
    expect(read(root, 'renovate.json')).toBe('{}\n');
    expect(has(root, '.claude-stack/pending/renovate.json')).toBe(true);
  });

  it.each([
    ['workflow.git', 'git: github', 'git: gitlab', 'only set up for GitHub'],
    ['another bot', 'dependencyBot: none', 'dependencyBot: dependabot', 'is already "dependabot"'],
  ])('[C-ADD-07] refuses with %s', async (_, from, to, message) => {
    const root = await project();
    write(root, '.claude-stack/project.yaml', read(root, '.claude-stack/project.yaml').replace(from, to));
    commit(root);
    await expect(run(root, 'dependency-bot', 'renovate')).rejects.toThrow(message);
  });

  it('refuses dependabot for a language it has no configuration for', async () => {
    const manifest = preset('nest-next-pg', (m) => {
      m.language = 'auto';
      m.workflow.ci = 'none';
    });
    await expect(run(await project({ code: false, manifest }), 'dependency-bot', 'dependabot')).rejects.toThrow('language "auto"');
  });
});

describe('cc-ai-stack add without a usable module', () => {
  it('[C-ADD-09] lists the modules with their state', async () => {
    const root = await project();
    expect(await run(root)).toBe(0);
    expect(text()).toContain('sentry  (available)');
    expect(text()).toContain('agent claude-code  (enabled)');
    expect(status(root)).toBe('');
    output = [];
    expect(await run(tempDir())).toBe(0);
    expect(text()).toContain('mobile expo');
  });

  it.each<[string, string?]>([['auth'], ['mobile'], ['mobile', 'flutter'], ['sentry', 'x'], ['toString']])('[C-ADD-09] rejects %s %s', async (module, id) => {
    await expect(run(await project(), module, id)).rejects.toThrow('mobile <expo>');
  });

  it('needs a manifest', async () => {
    await expect(run(tempDir(), 'sentry')).rejects.toThrow('project.yaml');
  });

  it('[C-ADD-10] refuses a code module in an adopted project', async () => {
    const root = await adopted();
    await expect(run(root, 'sentry')).rejects.toThrow('dev-workflow');
    await expect(run(root, 'mobile', 'expo')).rejects.toThrow('dev-workflow');
    expect(status(root)).toBe('');
  });
});

async function adopted(level = '1'): Promise<string> {
  const root = tempDir();
  write(root, 'package.json', '{"name":"theirs"}\n');
  write(root, 'AGENTS.md', '# Their rules\n');
  git(root, 'init', '-q', '-b', 'main');
  commit(root);
  git(root, 'remote', 'add', 'origin', 'https://github.com/example/theirs.git');
  await adopt({ dir: root, lang: 'en', level, yes: true, noBranch: true });
  commit(root);
  output = [];
  return root;
}
