// A stack pack is: files to remove from the generator output, files to copy and a package.json patch.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetUrl, readAsset } from '../assets-dir';

type Json = Record<string, unknown>;
export type Pack = {
  target: string;
  remove?: string[];
  package?: Json;
  /** Overlay files copied as they are: they hold text that looks like a placeholder, such as the Maven wrapper scripts. */
  verbatim?: string[];
};

export const listFiles = (root: string, dir = root): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== 'node_modules' && entry.name !== '.git')
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? listFiles(root, path) : [relative(root, path)];
    });

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Deep merge where null removes the key. */
export function mergeJson(base: Json, patch: Json): Json {
  const result = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete result[key];
    else result[key] = isObject(value) ? mergeJson(isObject(result[key]) ? result[key] : {}, value) : value;
  }
  return result;
}

// npm drops dotfiles such as .gitignore from packages, so assets use a leading "_" instead.
// Expo Router's "_layout" and Python's "__init__" are the exceptions: there the underscore is part of the name.
const toTargetPath = (path: string): string => path.split(sep).map((part) => part.replace(/^_(?!_|layout\.)/, '.')).join('/');

const fill = (text: string, values: Record<string, string>): string =>
  text.replace(/__([A-Z][A-Z_]*?)__/g, (whole, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Unknown placeholder ${whole}`);
    return value;
  });

/** Copies the files of one asset directory under "target", filling the placeholders. */
function copyDirectory(source: string, target: string, values: Record<string, string>, verbatim: string[] = []): void {
  if (!existsSync(source)) return;
  for (const path of listFiles(source)) {
    const destination = join(target, toTargetPath(path));
    mkdirSync(dirname(destination), { recursive: true });
    const text = readFileSync(join(source, path), 'utf8');
    writeFileSync(destination, verbatim.includes(path.split(sep).join('/')) ? text : fill(text, values));
  }
}

/** Writes the "env" directory of a pack into "directory", once for one environment. */
export function applyEnvironment(staging: string, name: string, directory: string, values: Record<string, string>): void {
  const pack = JSON.parse(readAsset(`stacks/${name}/pack.json`)) as Pack;
  copyDirectory(fileURLToPath(assetUrl(`stacks/${name}/env`)), join(staging, pack.target, directory), values);
}

export function applyPack(staging: string, name: string, values: Record<string, string>): void {
  const pack = JSON.parse(readAsset(`stacks/${name}/pack.json`)) as Pack;
  const target = join(staging, pack.target);

  for (const path of pack.remove ?? []) rmSync(join(target, path), { recursive: true, force: true });

  copyDirectory(fileURLToPath(assetUrl(`stacks/${name}/overlay`)), target, values, pack.verbatim);

  if (pack.package) {
    const file = join(target, 'package.json');
    const current = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Json) : {};
    writeFileSync(file, `${JSON.stringify(mergeJson(current, pack.package), null, 2)}\n`);
  }
}
