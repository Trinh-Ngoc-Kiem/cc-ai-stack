import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backlogSync, repoFromUrl } from '../../src/commands/backlog';
import { listMarkedIssues } from '../../src/backlog/gh';
import { parseBacklog } from '../../src/backlog/parse';
import { planSync } from '../../src/backlog/plan';
import { translate } from '../../src/i18n/i18n';
import { fakeGh, type FakeGhState } from '../support/fake-gh';
import { SAMPLE } from './backlog-parse.test';
import { tempDir } from './helpers';

let output: string[] = [];
beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
});
afterEach(() => vi.restoreAllMocks());

const project = (backlog: string = SAMPLE, manifest?: string) => {
  const dir = tempDir();
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs/backlog.md'), backlog);
  if (manifest) {
    mkdirSync(join(dir, '.claude-stack'));
    writeFileSync(join(dir, '.claude-stack/project.yaml'), manifest);
  }
  return dir;
};
const backlogOf = (dir: string) => readFileSync(join(dir, 'docs/backlog.md'), 'utf8');
const creates = (state: FakeGhState) => state.calls.filter(([a, b]) => b === 'create' || (a === 'api' && b !== '--paginate'));
const run = (dir: string, state: ReturnType<typeof fakeGh>, extra: object = {}) =>
  backlogSync({ dir, lang: 'en', apply: true, gh: state.run, today: '2026-12-10', ...extra });

describe('backlog sync', () => {
  it('[S-01] a dry run lists the plan and creates nothing', async () => {
    const dir = project();
    const gh = fakeGh();
    expect(await run(dir, gh, { apply: false })).toBe(0);
    expect(creates(gh.state)).toEqual([]);
    expect(backlogOf(dir)).toBe(SAMPLE);
    const text = output.join('\n');
    expect(text).toContain('Repository: acme/app');
    expect(text).toContain('Labels to create (7)');
    expect(text).toContain('Milestones to create (1): M1 — MVP');
    expect(text).toContain('Issues to create (2):');
    expect(text).toContain('Tasks that already have an issue: 1');
    expect(text).toContain('Dry run');
  });

  it('[S-02] apply creates everything, records the numbers, and a second run creates nothing', async () => {
    const dir = project();
    const gh = fakeGh();
    await run(dir, gh);
    expect(gh.state.milestones).toEqual(['M1 — MVP']);
    expect(gh.state.labels.sort()).toEqual(['epic:authentication', 'epic:ha-tang-ci', 'risk', 'size:M', 'size:S', 'type:chore', 'type:feature']);
    expect(gh.state.issues.map((i) => i.title)).toEqual(['Register and log in', 'Set up CI']);
    expect(gh.state.issues[0]).toMatchObject({ labels: ['size:M', 'type:feature', 'epic:authentication', 'risk'], milestone: 'M1 — MVP' });
    expect(gh.state.issues[0]!.body).toContain('Given a new email');
    expect(gh.state.issues[0]!.body).toContain('**Risk:** passwords');
    expect(gh.state.issues[0]!.body).toContain('<!-- cc-backlog:B-001 -->');

    const after = backlogOf(dir);
    const parsed = parseBacklog(after);
    expect(parsed.ok && parsed.backlog.tasks.map((t) => t.issue)).toEqual([100, 7, 101]);
    expect(after).toContain('- **Status:** Synced 2026-12-10');
    // Only the status line and the two Issue cells changed.
    const was = SAMPLE.split('\n');
    const changed = after.split('\n').flatMap((line, i) => (line === was[i] ? [] : [i]));
    expect(changed).toHaveLength(3);

    const before = creates(gh.state).length;
    output = [];
    await run(dir, gh);
    expect(creates(gh.state)).toHaveLength(before);
    expect(backlogOf(dir)).toBe(after);
    expect(output.join('\n')).toContain('Nothing to create');
  });

  it('[S-03] an issue that already carries the marker is linked, not created again', async () => {
    const dir = project();
    const gh = fakeGh({ issues: [{ number: 55, title: 'x', labels: [], body: 'text\n\n<!-- cc-backlog:B-001 -->' }] });
    await run(dir, gh);
    const parsed = parseBacklog(backlogOf(dir));
    expect(parsed.ok && parsed.backlog.tasks.map((t) => t.issue)).toEqual([55, 7, 101]);
    expect(gh.state.issues.map((i) => i.title)).toEqual(['x', 'Set up CI']);
  });

  it('[S-04] labels and milestones that exist are not created, whatever their letter case', async () => {
    const dir = project();
    const gh = fakeGh({ labels: ['Size:M', 'type:feature', 'RISK'], milestones: ['M1 — MVP'] });
    await run(dir, gh);
    expect(gh.state.labels).not.toContain('size:M');
    expect(gh.state.labels).not.toContain('risk');
    expect(gh.state.milestones).toEqual(['M1 — MVP']);
  });

  it('[S-05] stops on a gh failure and keeps the numbers written so far; a rerun finishes', async () => {
    const dir = project();
    const gh = fakeGh({ failIssueAt: 1 });
    await expect(run(dir, gh)).rejects.toThrow('gh issue create failed: HTTP 502');
    const half = backlogOf(dir);
    expect(parseBacklog(half)).toMatchObject({ ok: true, backlog: { status: 'approved', tasks: [{ issue: 100 }, { issue: 7 }, { issue: undefined }] } });

    gh.state.failIssueAt = undefined;
    await run(dir, gh);
    expect(gh.state.issues).toHaveLength(2);
    expect(backlogOf(dir)).toContain('Synced 2026-12-10');
  });

  it('[S-06] skips finished and dropped tasks that never got an issue', async () => {
    const dir = project(SAMPLE.replace('| todo | passwords |', '| done | passwords |').replace('| todo | |', '| dropped | |'));
    const gh = fakeGh();
    await run(dir, gh);
    expect(gh.state.issues).toEqual([]);
    expect(output.join('\n')).toContain('Nothing to create');
  });

  it('[S-07] new rows in a synced backlog are created and old ones are left alone', async () => {
    const dir = project();
    const gh = fakeGh();
    await run(dir, gh);
    const row = '| B-004 | Add search | feature | S | M1 | B-001 | | todo | — |';
    writeFileSync(join(dir, 'docs/backlog.md'), backlogOf(dir).replace(/(\| B-003 .*\n)/, `$1${row}\n`).replace(/Synced [\d-]+/, 'Approved'));
    await run(dir, gh);
    expect(gh.state.issues.map((i) => i.title)).toEqual(['Register and log in', 'Set up CI', 'Add search']);
    expect(gh.state.issues[2]!.body).toContain('**Depends on:** B-001 (#100)');
  });
});

describe('review findings', () => {
  it('[R-01] new rows in a synced backlog need a new approval before --apply, but a dry run is fine', async () => {
    const dir = project();
    const gh = fakeGh();
    await run(dir, gh);
    const row = '| B-004 | Add search | feature | S | M1 | B-001 | | todo | — |';
    writeFileSync(join(dir, 'docs/backlog.md'), backlogOf(dir).replace(/(\| B-003 .*\n)/, `$1${row}\n`));
    const before = gh.state.issues.length;
    await expect(run(dir, gh)).rejects.toThrow('has new tasks since the last sync');
    expect(gh.state.issues).toHaveLength(before);
    await run(dir, gh, { apply: false });
    expect(output.join('\n')).toContain('Issues to create (1)');
  });

  it('[R-02] a task depending on a task created in the same run links its issue number', async () => {
    const dir = project(SAMPLE.replace('| #7 |', '| |').replace('| B-001 | Register and log in | feature | M | M1 | — | | todo | passwords |', '| B-001 | Register and log in | feature | M | M1 | — | | todo | passwords |'));
    const gh = fakeGh();
    await run(dir, gh);
    expect(gh.state.issues[1]!.body).toContain('**Depends on:** B-001 (#100)');
  });

  it('[R-03] asks gh about github.com only, so another host with a bad token does not block a sync', async () => {
    const gh = fakeGh();
    await run(project(), gh, { apply: false });
    expect(gh.state.calls[0]).toEqual(['auth', 'status', '--hostname', 'github.com']);
  });
});

describe('backlog sync command', () => {
  const MANIFEST = (tasks: string, lang = 'en') => `schemaVersion: 1\nname: x\ntype: fullstack\nlayout: { kind: monorepo, tool: turborepo, packageManager: pnpm }\nlanguage: typescript\nbackend: { framework: nestjs, api: [rest] }\nfrontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }\nmobile: none\ndata: { db: postgres, orm: prisma, cache: none, queue: none, storage: none }\nauth: self-jwt\naiFeatures: none\ninfra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }\nworkflow: { git: github, ci: github-actions, tasks: ${tasks}, unit: jest, e2e: playwright, coverage: 80, lint: eslint-prettier }\nai: { agents: [claude-code], lang: ${lang} }\n`;

  it('[S-10] refuses a missing or unreadable backlog and names the lines', async () => {
    await expect(run(tempDir(), fakeGh())).rejects.toThrow('docs/backlog.md does not exist');
    const dir = project(SAMPLE.replace('| doing |', '| started |'));
    const gh = fakeGh();
    await expect(run(dir, gh)).rejects.toThrow(/docs\/backlog\.md:\d+: B-002: state must be one of/);
    expect(gh.state.calls).toEqual([]);
  });

  it('[S-11] refuses a backlog that is not approved, even for a dry run', async () => {
    const dir = project(SAMPLE.replace('Approved', 'Draft'));
    const gh = fakeGh();
    await expect(run(dir, gh, { apply: false })).rejects.toThrow('not approved yet');
    expect(gh.state.calls).toEqual([]);
  });

  it('[S-12] leaves other trackers alone and exits 0', async () => {
    const dir = project(SAMPLE, MANIFEST('jira'));
    const gh = fakeGh();
    expect(await run(dir, gh)).toBe(0);
    expect(output.join('\n')).toContain('"jira"');
    expect(gh.state.calls).toEqual([]);
    expect(await run(project(SAMPLE.replace('github-issues (acme/app)', 'linear')), fakeGh())).toBe(0);
  });

  it('[S-13] needs a logged-in gh and a repository', async () => {
    await expect(run(project(), fakeGh({ authenticated: false }))).rejects.toThrow('missing or not logged in');
    const noRepo = project(SAMPLE.replace(' (acme/app)', ''));
    await expect(run(noRepo, fakeGh())).rejects.toThrow('Cannot tell which GitHub repository');
    await expect(run(project(), fakeGh(), { repo: 'not a repo' })).rejects.toThrow('Cannot tell which GitHub repository');
  });

  it('[S-14] takes the repository from --repo first, then the backlog, then the git remote', async () => {
    const gh = fakeGh();
    await run(project(), gh, { repo: 'other/place', apply: false });
    expect(gh.state.calls.find((c) => c[0] === 'label')).toContain('other/place');

    const dir = project(SAMPLE.replace(' (acme/app)', ''));
    await execa('git', ['init', '-q'], { cwd: dir });
    await execa('git', ['remote', 'add', 'origin', 'git@github.com:acme/fromgit.git'], { cwd: dir });
    const viaGit = fakeGh();
    await run(dir, viaGit, { apply: false });
    expect(viaGit.state.calls.find((c) => c[0] === 'label')).toContain('acme/fromgit');
  });

  it('[S-15] speaks the manifest language unless --lang says otherwise', async () => {
    const dir = project(SAMPLE.replace('Approved', 'Đã duyệt'), MANIFEST('github-issues', 'vi'));
    await backlogSync({ dir, apply: false, gh: fakeGh().run });
    expect(output.join('\n')).toContain('Label sẽ tạo');
    output = [];
    await backlogSync({ dir, lang: 'en', apply: false, gh: fakeGh().run });
    expect(output.join('\n')).toContain('Labels to create');
  });

  it.each([
    ['https://github.com/acme/app.git', 'acme/app'],
    ['https://github.com/acme/app', 'acme/app'],
    ['git@github.com:acme/my.app.git', 'acme/my.app'],
    ['ssh://git@github.com/acme/app.git', 'acme/app'],
    ['https://gitlab.com/acme/app.git', undefined],
  ])('[S-16] reads the repository from %s', (url, repo) => expect(repoFromUrl(url)).toBe(repo));
});

describe('planning details', () => {
  it('[S-20] lists nothing to do for a fully linked backlog and ignores markers of unknown tasks', () => {
    const parsed = parseBacklog(SAMPLE.replace('| M1 | — | | todo', '| M1 | — | #1 | todo').replace('| — | | | todo', '| — | | #2 | todo'));
    if (!parsed.ok) throw new Error('parse');
    const plan = planSync(parsed.backlog, { labels: new Set(), milestones: new Set(), marked: new Map([['B-099', 9]]) });
    expect(plan).toMatchObject({ labels: [], milestones: [], links: [], issues: [], linked: 3 });
  });

  it('[S-21] reads markers from the first issue that carries them and ignores issues without a body', async () => {
    const gh = fakeGh({ issues: [
      { number: 1, title: '', labels: [], body: '<!-- cc-backlog:B-001 -->' },
      { number: 2, title: '', labels: [], body: '<!-- cc-backlog:B-001 -->' },
      { number: 3, title: '', labels: [], body: null as unknown as string },
    ] });
    expect([...(await listMarkedIssues(gh.run, 'a/b'))]).toEqual([['B-001', 1]]);
  });

  it('[S-22] says what failed when gh returns bad output', async () => {
    const dir = project();
    const bad = fakeGh();
    const run = vi.fn(async (args: string[], input?: string) => (args[0] === 'issue' && args[1] === 'create' ? { stdout: 'created', stderr: '', exitCode: 0 } : bad.run(args, input)));
    await expect(backlogSync({ dir, lang: 'en', apply: true, gh: run })).rejects.toThrow('did not return an issue URL');
    expect(translate('en')('backlog.done', { count: '2' })).toContain('2');
  });
});
