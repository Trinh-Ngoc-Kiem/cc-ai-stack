// Reads the few manifest keys the hooks need, without a YAML dependency.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MANIFEST = '.claude-stack/project.yaml';

export function findProjectRoot(start) {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (existsSync(join(dir, MANIFEST))) return dir;
    if (dir === dirname(dir)) return undefined;
  }
}

const scalar = (value) => value.trim().replace(/^(["'])(.*)\1$/, '$2');

// Splits the inside of a flow collection on top-level commas.
function splitFlow(text) {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if (char === '{' || char === '[') depth++;
    if (char === '}' || char === ']') depth--;
    if (char === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts;
}

function value(text) {
  if (!text.startsWith('{')) return scalar(text);
  const map = {};
  for (const part of splitFlow(text.slice(1, text.lastIndexOf('}')))) {
    const match = part.match(/^\s*([\w.-]+)\s*:\s*(.*?)\s*$/s);
    if (match) map[match[1]] = value(match[2]);
  }
  return map;
}

/** Parses block and flow mappings; sequences and block scalars are skipped. */
export function parseYamlMap(source) {
  const root = {};
  const stack = [{ indent: -1, map: root }];
  let skipDeeperThan = Infinity;
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^( *)([\w.-]+):(?:\s+(.*))?$/);
    const indent = line.search(/\S/);
    if (indent === -1 || indent > skipDeeperThan) continue;
    skipDeeperThan = Infinity;
    if (!match) continue;
    const [, , key, rest = ''] = match;
    const text = rest.replace(/(^|\s)#.*$/, '').trim();
    while (stack.at(-1).indent >= indent) stack.pop();
    const parent = stack.at(-1).map;
    if (/^[|>]/.test(text)) skipDeeperThan = indent;
    else if (text) parent[key] = value(text);
    else {
      parent[key] = {};
      stack.push({ indent, map: parent[key] });
    }
  }
  return root;
}

/** Returns the manifest settings, or undefined when there is no readable manifest. */
export function readManifest(root) {
  let data;
  try {
    data = parseYamlMap(readFileSync(join(root, MANIFEST), 'utf8'));
  } catch {
    return undefined;
  }
  if (data.schemaVersion === undefined) return undefined;
  const format = data.ai?.hooks?.format;
  return {
    lang: data.ai?.lang === 'vi' ? 'vi' : 'en',
    lint: data.workflow?.lint,
    format: format === undefined ? data.origin !== 'adopt' : format === 'true',
  };
}
