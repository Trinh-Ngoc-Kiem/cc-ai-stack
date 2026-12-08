import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MANAGED_PATH, readManaged, writeFiles } from '../../src/fs/writer';
import { tempDir } from './helpers';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

describe('writeFiles', () => {
  it('creates files, including nested ones, and records their hashes', () => {
    const root = tempDir();
    const result = writeFiles(root, [
      { path: 'CLAUDE.md', content: 'a' },
      { path: 'docs/adr/0000-template.md', content: 'b' },
    ]);
    expect(result).toEqual({ written: ['CLAUDE.md', 'docs/adr/0000-template.md'], skipped: [] });
    expect(read(root, 'docs/adr/0000-template.md')).toBe('b');
    expect(readManaged(root).files).toEqual({ 'CLAUDE.md': sha('a'), 'docs/adr/0000-template.md': sha('b') });
  });

  it('never overwrites or adopts an existing file without confirmation', () => {
    const root = tempDir();
    writeFileSync(join(root, 'CLAUDE.md'), 'mine');
    const result = writeFiles(root, [{ path: 'CLAUDE.md', content: 'theirs' }]);
    expect(result).toEqual({ written: [], skipped: ['CLAUDE.md'] });
    expect(read(root, 'CLAUDE.md')).toBe('mine');
    expect(existsSync(join(root, MANAGED_PATH))).toBe(false);
  });

  it('overwrites a confirmed file and updates only its record', () => {
    const root = tempDir();
    writeFiles(root, [{ path: 'a', content: '1' }, { path: 'b', content: '1' }]);
    const result = writeFiles(root, [{ path: 'a', content: '2' }, { path: 'b', content: '2' }], {
      overwrite: new Set(['a']),
    });
    expect(result).toEqual({ written: ['a'], skipped: ['b'] });
    expect(readManaged(root).files).toEqual({ a: sha('2'), b: sha('1') });
  });

  it.each(['../out', '/etc/passwd', 'a/../../out', '', '.', MANAGED_PATH])(
    'rejects the path %j before writing anything',
    (path) => {
      const root = tempDir();
      expect(() => writeFiles(root, [{ path: 'ok', content: 'x' }, { path, content: 'x' }])).toThrow();
      expect(existsSync(join(root, 'ok'))).toBe(false);
    },
  );

  it('refuses to write through a symlink that leaves the project', () => {
    const root = tempDir();
    const outside = tempDir();
    symlinkSync(outside, join(root, 'docs'));
    symlinkSync(join(outside, 'target'), join(root, 'dangling'));
    expect(() => writeFiles(root, [{ path: 'docs/prd.md', content: 'x' }])).toThrow(/symlink/);
    expect(() => writeFiles(root, [{ path: 'dangling', content: 'x' }], { overwrite: new Set(['dangling']) })).toThrow(
      /symlink/,
    );
    expect(existsSync(join(outside, 'prd.md'))).toBe(false);
    expect(existsSync(join(outside, 'target'))).toBe(false);
  });

  it('stops on a corrupt managed.json instead of discarding it', () => {
    const root = tempDir();
    mkdirSync(join(root, '.claude-stack'));
    writeFileSync(join(root, MANAGED_PATH), '{oops');
    expect(() => writeFiles(root, [{ path: 'a', content: '1' }])).toThrow(MANAGED_PATH);
    expect(existsSync(join(root, 'a'))).toBe(false);
  });
});
