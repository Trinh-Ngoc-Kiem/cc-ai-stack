import { readFileSync } from 'node:fs';
import { parse, stringify } from 'yaml';
import { parseManifest, type Manifest } from './schema';

export const MANIFEST_PATH = '.claude-stack/project.yaml';

export function loadManifest(file: string): Manifest {
  let input: unknown;
  try {
    input = parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${file}: ${(error as Error).message}`, { cause: error });
  }
  const result = parseManifest(input);
  if (!result.ok) throw new Error(`Invalid manifest ${file}:\n  ${result.errors.join('\n  ')}`);
  return result.manifest;
}

export const serializeManifest = (manifest: Manifest): string => stringify(manifest);
