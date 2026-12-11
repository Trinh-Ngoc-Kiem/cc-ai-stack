import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  changelogSection, checkConsistency, distTag, environmentProblems, planRelease, tagsToCreate, waitForRelease,
} from '../release-check.mjs';
import { publishPackages } from '../release-publish.mjs';

const REPO = 'git+https://github.com/kiemtn-98/cc-ai-stack.git';
const none = () => null;

function fixture({ cli = '0.10.0', alias = cli, dep = cli, changelog = `## ${cli}\n\n- x\n`, plugins = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'release-'));
  const write = (path, data) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), typeof data === 'string' ? data : JSON.stringify(data));
  };
  write('cli/package.json', { name: 'cc-ai-stack', version: cli, repository: { url: REPO } });
  write('packages/create-cc-ai-stack/package.json', {
    name: 'create-cc-ai-stack', version: alias, repository: { url: REPO }, dependencies: { 'cc-ai-stack': dep },
  });
  write('CHANGELOG.md', `# Changelog\n\n## [Unreleased]\n\n${changelog}`);
  for (const [name, version] of Object.entries(plugins)) {
    write(`plugins/${name}/.claude-plugin/plugin.json`, { name, version });
  }
  return root;
}

const plan = (root, extra = {}) => planRelease({ root, lookup: none, tags: [], ...extra });

test('[C-REL-01] a consistent, unreleased version passes and publishes both packages', () => {
  assert.deepEqual(plan(fixture()), { version: '0.10.0', distTag: 'latest', publish: { cli: true, alias: true } });
});

test('[C-REL-02] a drifting alias version or dependency fails and names the file and value', () => {
  assert.match(checkConsistency(fixture({ alias: '0.9.0' })).join('\n'), /create-cc-ai-stack\/package\.json.*0\.9\.0/);
  for (const dep of ['^0.10.0', '0.9.0', 'workspace:*']) {
    const errors = checkConsistency(fixture({ dep })).join('\n');
    assert.match(errors, /dependencies/);
    assert.ok(errors.includes(dep), dep);
  }
  assert.throws(() => plan(fixture({ dep: '^0.10.0' })), /dependencies/);
});

test('a version that is not plain semver fails', () => {
  assert.match(checkConsistency(fixture({ cli: '1.0.0; echo x' })).join('\n'), /not a valid version/);
});

test('a repository url that differs from this repo fails, because provenance would be refused', () => {
  const root = fixture();
  writeFileSync(join(root, 'cli/package.json'), JSON.stringify({ name: 'cc-ai-stack', version: '0.10.0' }));
  assert.match(checkConsistency(root).join('\n'), /repository\.url/);
});

test('[C-REL-03] a changelog with only [Unreleased] fails', () => {
  assert.throws(() => plan(fixture({ changelog: '- pending\n' })), /CHANGELOG\.md.*## 0\.10\.0/);
  assert.throws(() => plan(fixture({ changelog: '## 0.10.0\n\n## 0.9.0\n\n- old\n' })), /CHANGELOG\.md/);
});

test('[C-REL-04] a version already on npm for both packages is refused', () => {
  assert.throws(() => plan(fixture(), { lookup: () => 'sha512-x' }), /already published/);
});

test('[C-REL-05] when only one package is on npm, only the missing one is published', () => {
  const lookup = (name) => (name === 'cc-ai-stack' ? 'sha512-x' : null);
  assert.deepEqual(plan(fixture(), { lookup }).publish, { cli: false, alias: true });
});

test('a registry error is not read as "not published"', () => {
  const lookup = () => { throw new Error('ETIMEDOUT'); };
  assert.throws(() => plan(fixture(), { lookup }), /ETIMEDOUT/);
});

test('[C-REL-06] prereleases go to next, releases to latest', () => {
  assert.equal(distTag('0.10.0-rc.0'), 'next');
  assert.equal(distTag('0.10.0'), 'latest');
});

test('[C-REL-07] an existing CLI tag is refused', () => {
  assert.throws(() => plan(fixture(), { tags: ['cli--v0.10.0'] }), /cli--v0\.10\.0/);
});

test('[C-REL-10] a run from another branch is refused', () => {
  assert.throws(() => plan(fixture(), { ref: 'refs/heads/feat/x' }), /main/);
  assert.ok(plan(fixture(), { ref: 'refs/heads/main' }));
});

test('[C-REL-08] the changelog section is cut out for the release notes', () => {
  const log = '# C\n\n## 0.10.0\n\n### Added\n- a\n\n## 0.10.0-rc.0\n\n- rc\n\n## 0.1.0\n\n### Fixed\n- last\n';
  assert.equal(changelogSection(log, '0.10.0'), '### Added\n- a');
  assert.equal(changelogSection(log, '0.10.0-rc.0'), '- rc');
  assert.equal(changelogSection(log, '0.1.0'), '### Fixed\n- last');
  assert.equal(changelogSection(log, '0.1'), null);
});

test('[C-REL-12] a prerelease creates only the CLI tag', () => {
  const root = fixture({ cli: '0.10.0-rc.0', plugins: { cc: '0.10.0' } });
  assert.deepEqual(tagsToCreate({ root, tags: [] }), [{ tag: 'cli--v0.10.0-rc.0', message: 'cc-ai-stack 0.10.0-rc.0' }]);
});

test('a release also tags plugin versions that have no tag, but no plugin prerelease', () => {
  const root = fixture({ plugins: { cc: '0.10.0', 'cc-quality': '0.1.0', next: '1.0.0-rc.1' } });
  assert.deepEqual(tagsToCreate({ root, tags: ['cc-quality--v0.1.0'] }), [
    { tag: 'cli--v0.10.0', message: 'cc-ai-stack 0.10.0' },
    { tag: 'cc--v0.10.0', message: 'cc 0.10.0' },
  ]);
});

function tarballs(version = '0.10.0') {
  const dir = mkdtempSync(join(tmpdir(), 'tgz-'));
  const integrity = {};
  for (const name of ['cc-ai-stack', 'create-cc-ai-stack']) {
    writeFileSync(join(dir, `${name}-${version}.tgz`), name);
    integrity[name] = `sha512-${createHash('sha512').update(name).digest('base64')}`;
  }
  return { dir, integrity, version };
}

function publish(options) {
  const calls = [];
  const warnings = [];
  publishPackages({ run: (args) => calls.push(args), warn: (m) => warnings.push(m), lookup: none, ...options });
  return { calls, warnings };
}

test('publishes the tested tarballs, the CLI first, with the dist-tag of the version', () => {
  const { dir, version } = tarballs('0.10.0-rc.0');
  const { calls } = publish({ dir, version });
  assert.deepEqual(calls, [
    ['publish', join(dir, 'cc-ai-stack-0.10.0-rc.0.tgz'), '--access', 'public', '--tag', 'next'],
    ['publish', join(dir, 'create-cc-ai-stack-0.10.0-rc.0.tgz'), '--access', 'public', '--tag', 'next'],
  ]);
});

test('[C-REL-05] a rerun skips a package that npm already has with the same content', () => {
  const { dir, version, integrity } = tarballs();
  const lookup = (name) => (name === 'cc-ai-stack' ? integrity[name] : null);
  const { calls } = publish({ dir, version, lookup });
  assert.equal(calls.length, 1);
  assert.match(calls[0][1], /create-cc-ai-stack-0\.10\.0\.tgz$/);
});

test('a published package with other content stops the run before anything is published', () => {
  const { dir, version } = tarballs();
  const calls = [];
  const lookup = (name) => (name === 'create-cc-ai-stack' ? 'sha512-other' : null);
  assert.throws(
    () => publishPackages({ dir, version, lookup, run: (a) => calls.push(a), warn: () => {} }),
    /create-cc-ai-stack@0\.10\.0.*differs/,
  );
  assert.equal(calls.length, 0);
});

test('[C-REL-11] a dry run passes --dry-run and only warns about other content', () => {
  const { dir, version } = tarballs();
  const lookup = (name) => (name === 'cc-ai-stack' ? 'sha512-other' : null);
  const { calls, warnings } = publish({ dir, version, lookup, dryRun: true });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('--dry-run'));
  assert.match(warnings.join(), /differs/);
});

test('a strict dry run fails where the real publish would', () => {
  const { dir, version } = tarballs();
  const lookup = (name) => (name === 'cc-ai-stack' ? 'sha512-other' : null);
  assert.throws(() => publish({ dir, version, lookup, dryRun: true, strict: true }), /differs/);
});

test('the repository itself is consistent (the check CI runs on every pull request)', () => {
  const script = fileURLToPath(new URL('../release-check.mjs', import.meta.url));
  assert.match(execFileSync(process.execPath, [script, '--offline'], { encoding: 'utf8' }), /consistent/);
});

const protectedEnvironment = {
  can_admins_bypass: false,
  protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User' }] }],
  deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
};
const mainOnly = [{ name: 'main', type: 'branch' }];

test('an npm environment with reviewers, main only and no admin bypass is accepted', () => {
  assert.deepEqual(environmentProblems(protectedEnvironment, mainOnly), []);
});

test('an npm environment that does not hold a publish back is refused', () => {
  const problems = (change, policies = mainOnly) =>
    environmentProblems({ ...protectedEnvironment, ...change }, policies).join('\n');
  assert.match(problems({ protection_rules: [] }), /reviewer/);
  assert.match(problems({ protection_rules: [{ type: 'required_reviewers', reviewers: [] }] }), /reviewer/);
  assert.match(problems({ can_admins_bypass: true }), /bypass/);
  assert.match(problems({ deployment_branch_policy: null }), /main/);
  assert.match(problems({ deployment_branch_policy: { protected_branches: true, custom_branch_policies: false } }), /main/);
  assert.match(problems({}, []), /main/);
  assert.match(problems({}, [{ name: '*', type: 'branch' }]), /main/);
  assert.match(problems({}, [{ name: 'main', type: 'tag' }]), /main/);
  assert.match(problems({}, [...mainOnly, { name: 'release/*', type: 'branch' }]), /main/);
});

function registry({ listedAfter = 0, servedAfter = 0 } = {}) {
  let seconds = 0;
  const requested = [];
  return {
    requested,
    elapsed: () => seconds,
    options: {
      version: '0.10.0',
      lookup: () => (seconds >= listedAfter ? 'sha512-x' : null),
      probe: async (url) => {
        requested.push({ url, seconds });
        return seconds >= servedAfter;
      },
      sleep: async (ms) => { seconds += ms / 1000; },
    },
  };
}

// 0.10.0-rc.0: npm listed the version minutes before it served the tarball, and the CDN kept the 404 for 300 s.
test('the wait outlasts a 404 that the CDN caches for five minutes', async () => {
  const fake = registry({ servedAfter: 420 });
  await waitForRelease(fake.options);
  assert.ok(fake.elapsed() >= 420);
  assert.deepEqual([...new Set(fake.requested.map((r) => r.url))], [
    'https://registry.npmjs.org/cc-ai-stack/-/cc-ai-stack-0.10.0.tgz',
    'https://registry.npmjs.org/create-cc-ai-stack/-/create-cc-ai-stack-0.10.0.tgz',
  ]);
});

test('no tarball is requested before npm lists the version, so no 404 gets cached early', async () => {
  const fake = registry({ listedAfter: 60 });
  await waitForRelease(fake.options);
  assert.ok(fake.requested.every((r) => r.seconds >= 60));
});

test('the wait gives up and names what is missing', async () => {
  const fake = registry({ servedAfter: Infinity });
  await assert.rejects(waitForRelease(fake.options), /cc-ai-stack@0\.10\.0/);
  assert.ok(fake.elapsed() <= 1200);
});
