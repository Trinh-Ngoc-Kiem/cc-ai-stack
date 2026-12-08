import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifest, serializeManifest } from '../../src/manifest/io';
import { fixtureText, tempDir } from './helpers';

const write = (content: string): string => {
  const file = join(tempDir(), 'project.yaml');
  writeFileSync(file, content);
  return file;
};

describe('manifest io', () => {
  it('round-trips through YAML without loss', () => {
    const first = loadManifest(write(fixtureText));
    expect(loadManifest(write(serializeManifest(first)))).toEqual(first);
  });

  it('names the file and the field when invalid', () => {
    const file = write(fixtureText.replace('coverage: 80', 'coverage: 200'));
    expect(() => loadManifest(file)).toThrow(new RegExp(`${file}[\\s\\S]*workflow\\.coverage`));
  });

  it('names the file on broken YAML and on a missing file', () => {
    const file = write('a: [');
    expect(() => loadManifest(file)).toThrow(file);
    expect(() => loadManifest('/nonexistent/project.yaml')).toThrow('/nonexistent/project.yaml');
  });
});
