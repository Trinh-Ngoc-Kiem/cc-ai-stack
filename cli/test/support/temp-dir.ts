// Tests create hundreds of temporary projects. They all go under one folder per run, which is removed
// afterwards: left in /tmp they use up its inodes after a few runs.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'cc-ai-stack-tests-'));
  // Set before the workers start, so tempDir() and the code under test both use it.
  process.env.TMPDIR = directory;
  return () => rmSync(directory, { recursive: true, force: true });
}
