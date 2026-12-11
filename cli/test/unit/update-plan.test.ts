import { describe, expect, it } from 'vitest';
import { hashOf, readManaged } from '../../src/fs/writer';
import { operationsBetween } from '../../src/update/changelog';
import { planUpdate } from '../../src/update/plan';
import { compareVersions } from '../../src/update/version';
import { tempDir } from './helpers';
import { write } from './update-helpers';

describe('[C-UPD-06] a file this version no longer ships', () => {
  const plan = async (disk: string | undefined) => {
    const root = tempDir();
    write(root, '.claude-stack/managed.json', JSON.stringify({ schemaVersion: 1, files: { 'scripts/old.sh': hashOf('old\n') } }));
    if (disk !== undefined) write(root, 'scripts/old.sh', disk);
    return planUpdate(root, { managed: readManaged(root), rendered: [], retired: ['scripts/old.sh'] });
  };

  it('is deleted when untouched', async () => {
    const result = await plan('old\n');
    expect(result.items).toMatchObject([{ path: 'scripts/old.sh', status: 'delete' }]);
    expect(result.managed.files).toEqual({});
  });

  it('is kept and reported when edited', async () => {
    const result = await plan('mine\n');
    expect(result.items).toMatchObject([{ path: 'scripts/old.sh', status: 'retired-kept' }]);
    expect(result.managed.files['scripts/old.sh']).toBe(hashOf('old\n'));
  });

  it('is forgotten when already gone', async () => {
    const result = await plan(undefined);
    expect(result.items).toMatchObject([{ status: 'record' }]);
    expect(result.managed.files).toEqual({});
  });

  it('is never deleted without being listed as retired', async () => {
    const root = tempDir();
    write(root, 'scripts/generated.sh', 'x');
    const managed = { schemaVersion: 1 as const, files: { 'scripts/generated.sh': hashOf('x') } };
    expect((await planUpdate(root, { managed, rendered: [], retired: [] })).items).toEqual([]);
  });
});

describe('versions and the changelog', () => {
  it.each([
    ['0.10.0', '0.9.0', 1], ['0.10.0-rc.1', '0.10.0', -1], ['0.10.0-rc.2', '0.10.0-rc.10', -1],
    ['0.10.0-rc.0', '0.10.0-rc.0', 0], ['1.0.0', '0.99.9', 1], ['0.10.0', '0.10.0-rc.1', 1], ['0.10.0-rc', '0.10.0-rc.1', -1],
  ])('compare %s with %s', (a, b, sign) => expect(Math.sign(compareVersions(a, b))).toBe(sign));

  const log = '# Changelog\n\n## [Unreleased]\n### Operations\n- later\n\n## 0.10.0\n\n### Operations\n- Add FOO to .env\n\n### Fixed\n- x\n\n## 0.9.0\n### Operations\n- old\n';

  it('collects the operation notes of the versions in between', () => {
    expect(operationsBetween(log, '0.9.0', '0.10.0')).toEqual(['0.10.0', '- Add FOO to .env']);
    expect(operationsBetween(log, '0.10.0', '0.10.0')).toEqual([]);
    expect(operationsBetween('', '0.9.0', '0.10.0')).toEqual([]);
  });
});
