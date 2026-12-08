import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

export const fixtureText = readFileSync(new URL('../fixtures/project.yaml', import.meta.url), 'utf8');

// Fresh mutable copy of the valid manifest, so each test can break one thing.
export const validManifest = (): Record<string, any> => parse(fixtureText); // eslint-disable-line @typescript-eslint/no-explicit-any

export const tempDir = (): string => mkdtempSync(join(tmpdir(), 'cc-ai-stack-'));
