import { readFileSync } from 'node:fs';

// This file sits one level below the package root both in src/ and in the bundled dist/.
export const readAsset = (path: string): string => readFileSync(new URL(`../assets/${path}`, import.meta.url), 'utf8');

export const assetUrl = (path: string): URL => new URL(`../assets/${path}`, import.meta.url);

export const cliVersion = (): string =>
  (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
