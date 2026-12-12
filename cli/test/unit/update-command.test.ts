import { rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirm } from '@clack/prompts';
import * as assets from '../../src/assets-dir';
import { adopt } from '../../src/commands/adopt';
import { remove } from '../../src/commands/remove';
import { update, type UpdateOptions } from '../../src/commands/update';
import { cliVersion } from '../../src/assets-dir';
import { hashOf } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { tempDir } from './helpers';
import { asOlder, commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';

const DEPLOY = 'scripts/deploy.sh';
const BRANCH = `chore/cc-ai-stack-update-${cliVersion()}`;
vi.mock('@clack/prompts', async (original) => ({ ...(await original()), confirm: vi.fn() }));
vi.mock('../../src/assets-dir', { spy: true });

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

const run = (root: string, options: UpdateOptions = {}) => update({ dir: root, lang: 'en', yes: true, ...options });
const text = () => output.join('\n');
const status = (root: string) => git(root, 'status', '--porcelain', '--untracked-files=all');
const lines = (content: string) => content.split('\n');
const editLine = (content: string, index: number, value: string) => lines(content).map((l, i) => (i === index ? value : l)).join('\n');

/** A project whose deploy.sh was written by an older version: its third line differs from today's. */
async function outdated(options?: Parameters<typeof project>[0]) {
  const root = await project(options);
  const latest = read(root, DEPLOY);
  asOlder(root, DEPLOY, (c) => editLine(c, 2, '# old line'));
  commit(root);
  return { root, latest };
}

describe('cc-ai-stack update', () => {
  it('[C-UPD-01][C-UPD-08] brings untouched files up to date on its own branch, then has nothing left', async () => {
    const { root, latest } = await outdated();
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest);
    expect(git(root, 'branch', '--show-current').trim()).toBe(BRANCH);
    expect(managedOf(root).files[DEPLOY]).toBe(hashOf(latest));
    expect(managedOf(root).generator).toEqual({ version: cliVersion() });
    expect(has(root, '.claude-stack/base')).toBe(false);
    expect(text()).toContain('claude plugin update cc@cc-ai-stack');
    // Nothing is committed by the tool.
    expect(status(root)).toContain(DEPLOY);

    commit(root);
    output = [];
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
    expect(text()).toContain('up to date');
  });

  it('[C-UPD-02] merges an edit elsewhere in the file and keeps it on the next run', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, `${read(root, DEPLOY)}# mine\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}# mine\n`);
    expect(managedOf(root).files[DEPLOY]).toBe(hashOf(latest));
    expect(read(root, `.claude-stack/base/${DEPLOY}`)).toBe(latest);

    commit(root);
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-02] merges again with the stored base when a later version changes the file', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, `${read(root, DEPLOY)}# mine\n`);
    commit(root);
    await run(root);
    // Pretend what was just applied came from an older version too.
    const older = editLine(latest, 4, '# older again');
    write(root, `.claude-stack/base/${DEPLOY}`, older);
    write(root, DEPLOY, `${older}# mine\n`);
    const managed = managedOf(root);
    managed.files[DEPLOY] = hashOf(older);
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await run(root, { noBranch: true })).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}# mine\n`);
  });

  it('[C-UPD-03][C-UPD-15] leaves conflict markers, exits 2, and refuses to run again until resolved', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, editLine(read(root, DEPLOY), 2, '# my own line'));
    commit(root);
    expect(await run(root)).toBe(2);
    const merged = read(root, DEPLOY);
    expect(merged).toMatch(/^<<<<<<< yours$/m);
    expect(merged).toContain('# my own line');
    expect(merged).toContain(lines(latest)[2]);
    expect(merged).toMatch(/^>>>>>>> cc-ai-stack/m);
    expect(text()).toContain(DEPLOY);

    await expect(run(root)).rejects.toThrow(DEPLOY);

    // Resolved in favour of the user: the same version has nothing more to say.
    write(root, DEPLOY, editLine(latest, 2, '# my own line'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-04] does not recreate a file the user deleted', async () => {
    const root = await project();
    rmSync(join(root, DEPLOY));
    commit(root);
    // Nothing to write, so nothing to confirm either: --yes is not needed past the terminal check.
    expect(await run(root)).toBe(0);
    expect(has(root, DEPLOY)).toBe(false);
    expect(text()).toContain(DEPLOY);
    expect(text()).toContain('up to date');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
    expect(status(root)).toBe('');
  });

  it('creates a file this version adds', async () => {
    const root = await project();
    const latest = read(root, DEPLOY);
    rmSync(join(root, DEPLOY));
    const managed = managedOf(root);
    delete managed.files[DEPLOY];
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest);
    expect(managedOf(root).files[DEPLOY]).toBe(hashOf(latest));
  });

  it.each([
    ['a file of the user at a path of the tool', (managed: { files: Record<string, string> }) => delete managed.files[DEPLOY]],
    ['an edited file without a base in git', (managed: { files: Record<string, string> }) => (managed.files[DEPLOY] = hashOf('never committed'))],
  ])('[C-UPD-05] puts the new version in pending for %s', async (_, forget) => {
    const root = await project();
    const latest = read(root, DEPLOY);
    write(root, DEPLOY, 'echo mine\n');
    const managed = managedOf(root);
    forget(managed);
    const before = managed.files[DEPLOY];
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe('echo mine\n');
    expect(read(root, `.claude-stack/pending/${DEPLOY}`)).toBe(latest);
    expect(managedOf(root).files[DEPLOY]).toBe(before);
    expect(text()).toContain(`.claude-stack/pending/${DEPLOY}`);
    // Pending files are ignored by git, so they neither block the next run nor get committed.
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--show-current').trim()).toBe('main');
  });

  it('[C-UPD-05] keeps the old record of a pending file while other files are written', async () => {
    const { root, latest } = await outdated();
    write(root, 'turbo.json', '{}\n');
    const managed = managedOf(root);
    managed.files['turbo.json'] = hashOf('never committed');
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest);
    expect(managedOf(root).files['turbo.json']).toBe(hashOf('never committed'));
    expect(has(root, '.claude-stack/pending/turbo.json')).toBe(true);
  });

  it('[C-UPD-07] never touches seed files', async () => {
    const root = await project();
    for (const path of ['CLAUDE.md', 'docs/prd.md', '.gitignore', 'apps/api/src/app.module.ts']) asOlder(root, path, () => `old ${path}\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'docs/prd.md')).toBe('old docs/prd.md\n');
    expect(read(root, 'apps/api/src/app.module.ts')).toBe('old apps/api/src/app.module.ts\n');
    expect(status(root)).toBe('');
  });

  it('[C-UPD-09] --dry-run shows the diff and writes nothing', async () => {
    const { root } = await outdated();
    expect(await run(root, { dryRun: true, yes: false })).toBe(0);
    expect(text()).toContain('-# old line');
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
    expect(has(root, '.claude-stack/pending')).toBe(false);
  });

  it('[C-UPD-10] stops on a dirty tree, outside git and when the branch exists', async () => {
    const { root } = await outdated();
    write(root, 'new-file', 'x');
    await expect(run(root)).rejects.toThrow(/uncommitted/);
    rmSync(join(root, 'new-file'));
    git(root, 'branch', BRANCH);
    await expect(run(root)).rejects.toThrow(BRANCH);
    const plain = await project();
    rmSync(join(plain, '.git'), { recursive: true });
    await expect(run(plain)).rejects.toThrow(/git repository/);
  });

  it('[C-UPD-11] refuses a project written by a newer version', async () => {
    const root = await project();
    const managed = managedOf(root);
    managed.generator = { version: '99.0.0' };
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    await expect(run(root)).rejects.toThrow(/99\.0\.0/);
  });

  it('[C-UPD-13] remove afterwards deletes what is untouched, keeps what the user edited, and leaves no base', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, `${read(root, DEPLOY)}# mine\n`);
    commit(root);
    await run(root);
    expect(await remove({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}# mine\n`);
    expect(has(root, 'turbo.json')).toBe(false);
    expect(has(root, `.claude-stack/base/${DEPLOY}`)).toBe(true);

    const clean = await outdated();
    await run(clean.root);
    write(clean.root, '.claude-stack/pending/x', 'x');
    write(clean.root, `.claude-stack/base/${DEPLOY}`, 'x');
    await remove({ dir: clean.root, lang: 'en', yes: true });
    expect(has(clean.root, '.claude-stack')).toBe(false);
  });

  it('[C-UPD-14] of a project that was only initialised updates the files of init', async () => {
    const root = await project({ code: false });
    const latest = read(root, '.claude/settings.json');
    asOlder(root, '.claude/settings.json', () => '{}\n');
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, '.claude/settings.json')).toBe(latest);
    expect(has(root, 'apps')).toBe(false);
    expect(has(root, 'turbo.json')).toBe(false);
  });

  it('keeps CRLF line endings and does not read them as an edit', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, read(root, DEPLOY).replaceAll('\n', '\r\n'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest.replaceAll('\n', '\r\n'));
  });

  it('[C-UPD-15] runs again on its own branch after a conflict was settled with the version of the tool', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, editLine(read(root, DEPLOY), 2, '# my own line'));
    commit(root);
    expect(await run(root)).toBe(2);
    write(root, DEPLOY, latest);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(git(root, 'branch', '--show-current').trim()).toBe(BRANCH);
    expect(has(root, '.claude-stack/base')).toBe(false);
  });

  it('keeps the line endings of a file that mixes them', async () => {
    const { root, latest } = await outdated();
    const mine = '# crlf\r\n# lf\n';
    write(root, DEPLOY, `${read(root, DEPLOY)}${mine}`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}${mine}`);
  });

  it('puts the new version in pending when git cannot merge the file', async () => {
    const { root } = await outdated();
    write(root, DEPLOY, 'binary\0content');
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe('binary\0content');
    expect(has(root, `.claude-stack/pending/${DEPLOY}`)).toBe(true);
  });

  it('[C-UPD-10] stops on an uncommitted change to a tracked file', async () => {
    const { root } = await outdated();
    write(root, DEPLOY, 'work in progress\n');
    await expect(run(root)).rejects.toThrow(/uncommitted/);
    expect(read(root, DEPLOY)).toBe('work in progress\n');
  });

  it('needs the manifest of a project made by init', async () => {
    const root = await project();
    rmSync(join(root, '.claude-stack/project.yaml'));
    commit(root);
    await expect(run(root)).rejects.toThrow(/project\.yaml/);
  });

  it('prints the operation notes of the releases since the project was written', async () => {
    const { root } = await outdated();
    vi.spyOn(assets, 'readChangelog').mockReturnValue(`# Changelog\n\n## ${cliVersion()}\n### Operations\n- Add FOO\n\n## 0.8.0\n### Operations\n- Old note\n`);
    const managed = managedOf(root);
    delete managed.generator;
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    await run(root);
    // Without a recorded version the project may be older than 0.9.0, so nothing is left out.
    expect(text()).toContain('- Add FOO');
    expect(text()).toContain('- Old note');
  });

  it.each([[false, 1], [true, 0]])('asks before writing; answer %s exits %i', async (answer, code) => {
    const { root, latest } = await outdated();
    const { stdin, stdout } = process;
    const tty = [stdin.isTTY, stdout.isTTY];
    stdin.isTTY = stdout.isTTY = true;
    vi.mocked(confirm).mockResolvedValueOnce(answer);
    try {
      expect(await run(root, { yes: false })).toBe(code);
    } finally {
      [stdin.isTTY, stdout.isTTY] = tty as [boolean, boolean];
    }
    expect(read(root, DEPLOY) === latest).toBe(answer);
    expect(git(root, 'branch', '--show-current').trim()).toBe(answer ? BRANCH : 'main');
  });

  it('leaves a symlinked file alone', async () => {
    const root = await project();
    rmSync(join(root, DEPLOY));
    symlinkSync(join(tempDir(), 'elsewhere'), join(root, DEPLOY));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(text()).toContain('symlink');
  });

  it('says so for a directory the tool never set up', async () => {
    const root = tempDir();
    expect(await run(root)).toBe(0);
    expect(text()).toContain('managed.json');
  });

  it('needs --yes or --dry-run without a terminal', async () => {
    const root = await project();
    await expect(run(root, { yes: false })).rejects.toThrow(/--yes/);
  });
});

describe('cc-ai-stack update of an adopted project', () => {
  const SETTINGS = '.claude/settings.json';

  async function adopted(level = '1') {
    const root = tempDir();
    write(root, 'CLAUDE.md', '# Mine\n');
    write(root, SETTINGS, '{\n  "model": "opus"\n}\n');
    write(root, 'package.json', '{ "name": "existing" }\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    expect(await adopt({ dir: root, lang: 'en', yes: true, noBranch: true, level })).toBe(0);
    commit(root);
    output = [];
    return root;
  }

  /** The block as an older version would have written it. */
  function olderBlock(root: string): string {
    const latest = read(root, 'CLAUDE.md');
    const older = latest.replace('<!-- cc-ai-stack:begin -->\n', '<!-- cc-ai-stack:begin -->\nold rule\n');
    write(root, 'CLAUDE.md', older);
    const managed = managedOf(root);
    managed.blocks['CLAUDE.md'].hash = hashOf(older.slice(older.indexOf('<!-- cc-ai-stack:begin'), older.indexOf('cc-ai-stack:end -->') + 'cc-ai-stack:end -->'.length));
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    return latest;
  }

  it.each(['0', '1'])('[C-UPD-12] updates an untouched block (level %s)', async (level) => {
    const root = await adopted(level);
    const latest = olderBlock(root);
    const older = read(root, 'CLAUDE.md');
    expect(await run(root)).toBe(0);
    if (level === '1') expect(read(root, 'CLAUDE.md')).toBe(latest);
    // Without a manifest there is nothing to render the block from.
    else {
      expect(read(root, 'CLAUDE.md')).toBe(older);
      expect(text()).toContain('cc-ai-stack adopt');
    }
  });

  it('[C-UPD-12] reports an edited block and a changed setting without writing them', async () => {
    const root = await adopted();
    olderBlock(root);
    write(root, 'CLAUDE.md', read(root, 'CLAUDE.md').replace('old rule', 'my rule'));
    write(root, SETTINGS, read(root, SETTINGS).replace('"cc@cc-ai-stack": true', '"cc@cc-ai-stack": false'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'CLAUDE.md')).toContain('my rule');
    expect(read(root, SETTINGS)).toContain('"cc@cc-ai-stack": false');
    expect(text()).toContain('CLAUDE.md');
    expect(text()).toContain(SETTINGS);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-12] does not add back a block or a setting the user removed, and creates no new files', async () => {
    const root = await adopted();
    write(root, 'CLAUDE.md', '# Mine\n');
    write(root, SETTINGS, '{\n  "model": "opus"\n}\n');
    rmSync(join(root, 'docs/plan.md'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'CLAUDE.md')).toBe('# Mine\n');
    expect(read(root, SETTINGS)).toBe('{\n  "model": "opus"\n}\n');
    expect(has(root, 'scripts')).toBe(false);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-12] changes the value of a setting the tool added and the user kept', async () => {
    const root = await adopted();
    const latest = read(root, SETTINGS);
    write(root, SETTINGS, latest.replace('"cc@cc-ai-stack": true', '"cc@cc-ai-stack": false'));
    const managed = managedOf(root);
    for (const entry of managed.json[SETTINGS].keys) if (entry.path[1] === 'cc@cc-ai-stack') entry.value = false;
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(JSON.parse(read(root, SETTINGS))).toEqual(JSON.parse(latest));
    expect(managedOf(root).json[SETTINGS].keys.find((e: { path: string[] }) => e.path[1] === 'cc@cc-ai-stack').value).toBe(true);
  });
});

describe('cc-ai-stack update on a Go project', () => {
  const MODULE = 'apps/api/go.mod';
  const HANDLER = 'apps/api/internal/items/handler.go';
  const DOCKERFILE = 'apps/api/Dockerfile';

  it('[C-UPD-01] leaves go.mod and the code the user changed alone and brings the Dockerfile up to date', async () => {
    const root = await project({ manifest: loadPreset('gin-next-pg', { name: 'demo', lang: 'en' }) });
    const latest = read(root, DOCKERFILE);
    asOlder(root, DOCKERFILE, (c) => `${c}# old line\n`);
    const module = `${read(root, MODULE)}// mine\n`;
    const handler = `${read(root, HANDLER)}// mine\n`;
    write(root, MODULE, module);
    write(root, HANDLER, handler);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DOCKERFILE)).toBe(latest);
    expect(read(root, MODULE)).toBe(module);
    expect(read(root, HANDLER)).toBe(handler);
  });
});

describe('cc-ai-stack update on a Spring Boot project', () => {
  const POM = 'apps/api/pom.xml';
  const CONTROLLER = 'apps/api/src/main/java/com/example/api/items/ItemController.java';
  const DOCKERFILE = 'apps/api/Dockerfile';

  it('[C-UPD-01] leaves the code the user changed alone and brings the Dockerfile up to date', async () => {
    const root = await project({ manifest: loadPreset('spring-next-pg', { name: 'demo', lang: 'en' }) });
    const latest = read(root, DOCKERFILE);
    asOlder(root, DOCKERFILE, (c) => `${c}# old line\n`);
    const pom = `${read(root, POM)}<!-- mine -->\n`;
    const controller = `${read(root, CONTROLLER)}// mine\n`;
    write(root, POM, pom);
    write(root, CONTROLLER, controller);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DOCKERFILE)).toBe(latest);
    expect(read(root, POM)).toBe(pom);
    expect(read(root, CONTROLLER)).toBe(controller);
  });

  it('keeps the Maven wrapper tracked: a changed script is merged, not overwritten silently', async () => {
    const root = await project({ manifest: loadPreset('spring-next-pg', { name: 'demo', lang: 'en' }) });
    const latest = read(root, 'apps/api/mvnw');
    asOlder(root, 'apps/api/mvnw', (c) => `${c}# old\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'apps/api/mvnw')).toBe(latest);
  });
});
