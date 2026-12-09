// Adds and removes individual entries of a JSON object by editing the text, so the rest keeps its formatting.
import { isDeepStrictEqual } from 'node:util';

export type JsonEntry = { path: [string, string]; value: unknown };
/** Top level key -> entries to add under it. */
export type JsonPatch = Record<string, Record<string, unknown>>;

type Member = { key: string; start: number; end: number; value: number };
type Span = { open: number; close: number; members: Member[] };

/** Original whitespace inside objects that were empty ("" is the root), restored on removal. */
export type Blanks = Record<string, string>;

export const keyName = (path: string[]): string => path.join('.');

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const split = (text: string) => ({ bom: text.startsWith('\uFEFF') ? '\uFEFF' : '', body: text.replace(/^\uFEFF/, '') });

export function parseObject(text: string): Record<string, unknown> {
  let data: unknown;
  try {
    data = JSON.parse(split(text).body);
  } catch (error) {
    throw new Error(`Invalid JSON: ${(error as Error).message}`, { cause: error });
  }
  if (!isObject(data)) throw new Error('Invalid JSON: the top level must be an object');
  return data;
}

const skipSpace = (text: string, i: number): number => {
  while (/\s/.test(text[i] ?? '')) i++;
  return i;
};

// The helpers below only ever see text that JSON.parse has accepted.
function stringEnd(text: string, i: number): number {
  for (i++; text[i] !== '"'; i++) if (text[i] === '\\') i++;
  return i + 1;
}

function valueEnd(text: string, i: number): number {
  if (text[i] === '"') return stringEnd(text, i);
  if (text[i] !== '{' && text[i] !== '[') {
    while (i < text.length && !/[\s,}\]]/.test(text[i]!)) i++;
    return i;
  }
  let depth = 0;
  do {
    if (text[i] === '"') i = stringEnd(text, i) - 1;
    else if (text[i] === '{' || text[i] === '[') depth++;
    else if (text[i] === '}' || text[i] === ']') depth--;
    i++;
  } while (depth);
  return i;
}

function objectAt(text: string, open: number): Span {
  const members: Member[] = [];
  let i = skipSpace(text, open + 1);
  while (text[i] !== '}') {
    const keyEnd = stringEnd(text, i);
    const value = skipSpace(text, skipSpace(text, keyEnd) + 1);
    const end = valueEnd(text, value);
    members.push({ key: JSON.parse(text.slice(i, keyEnd)) as string, start: i, end, value });
    i = skipSpace(text, end);
    if (text[i] === ',') i = skipSpace(text, i + 1);
  }
  return { open, close: i, members };
}

// Duplicate keys: the last one wins, as in JSON.parse.
const member = (span: Span, key: string): Member | undefined => [...span.members].reverse().find((m) => m.key === key);

function spanOf(text: string, path: string[]): Span {
  let span = objectAt(text, skipSpace(text, 0));
  for (const key of path) span = objectAt(text, member(span, key)!.value);
  return span;
}

function insert(text: string, path: string[], key: string, value: unknown): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const unit = /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';
  const span = spanOf(text, path);
  const last = span.members.at(-1);
  const inline = last !== undefined && !text.slice(span.open, span.close).includes('\n');
  const indent = unit.repeat(path.length + 1);
  const rendered = inline ? JSON.stringify(value) : JSON.stringify(value, null, unit).replace(/\n/g, `${eol}${indent}`);
  const entry = `${JSON.stringify(key)}:${inline && !/":\s/.test(text) ? '' : ' '}${rendered}`;
  if (inline) {
    const comma = /,\s/.test(text.slice(span.open, span.close)) || /":\s/.test(text) ? ', ' : ',';
    return text.slice(0, last.end) + comma + entry + text.slice(last.end);
  }
  if (last) return `${text.slice(0, last.end)},${eol}${indent}${entry}${text.slice(last.end)}`;
  return `${text.slice(0, span.open + 1)}${eol}${indent}${entry}${eol}${unit.repeat(path.length)}${text.slice(span.close)}`;
}

// The exact inverse of insert().
function remove(text: string, path: string[], key: string): string {
  const span = spanOf(text, path);
  const target = member(span, key)!;
  const index = span.members.indexOf(target);
  const previous = span.members[index - 1];
  const next = span.members[index + 1];
  if (previous) return text.slice(0, previous.end) + text.slice(target.end);
  if (next) return text.slice(0, target.start) + text.slice(next.start);
  return text.slice(0, span.open + 1) + text.slice(span.close);
}

export function mergeJson(
  text: string | undefined,
  patch: JsonPatch,
): { text: string; added: JsonEntry[]; parents: string[]; conflicts: string[]; blanks: Blanks } {
  const { bom, body } = split(text ?? '{}\n');
  const data = parseObject(body);
  let result = body;
  const added: JsonEntry[] = [];
  const parents: string[] = [];
  const conflicts: string[] = [];
  const blanks: Blanks = {};
  const add = (path: string[], key: string, value: unknown) => {
    const span = spanOf(result, path);
    if (!span.members.length && span.close > span.open + 1) blanks[keyName(path)] = result.slice(span.open + 1, span.close);
    result = insert(result, path, key, value);
  };
  for (const [top, entries] of Object.entries(patch)) {
    const current = Object.hasOwn(data, top) ? data[top] : undefined;
    if (current !== undefined && !isObject(current)) {
      conflicts.push(top);
      continue;
    }
    if (current === undefined) {
      add([], top, {});
      parents.push(top);
    }
    for (const [key, value] of Object.entries(entries)) {
      if (current && Object.hasOwn(current, key)) {
        if (!isDeepStrictEqual(current[key], value)) conflicts.push(keyName([top, key]));
        continue;
      }
      add([top], key, value);
      added.push({ path: [top, key], value });
    }
  }
  return { text: bom + result, added, parents, conflicts, blanks };
}

/** Removes entries still holding the recorded value (or listed in `force`), then emptied parents. */
export function unmergeJson(
  text: string,
  added: JsonEntry[],
  parents: string[],
  force: ReadonlySet<string> = new Set(),
  blanks: Blanks = {},
): { text: string; removed: JsonEntry[]; kept: string[] } {
  const { bom, body } = split(text);
  parseObject(body);
  let result = body;
  const removed: JsonEntry[] = [];
  const kept: string[] = [];
  for (const entry of [...added].reverse()) {
    const [top, key] = entry.path;
    const current = parseObject(result)[top];
    if (!isObject(current) || !Object.hasOwn(current, key)) continue;
    if (!isDeepStrictEqual(current[key], entry.value) && !force.has(keyName(entry.path))) {
      kept.push(keyName(entry.path));
      continue;
    }
    result = remove(result, [top], key);
    removed.push(entry);
  }
  for (const top of [...parents].reverse()) {
    const current = parseObject(result)[top];
    if (isObject(current) && !Object.keys(current).length) result = remove(result, [], top);
  }
  for (const [name, blank] of Object.entries(blanks)) {
    const path = name ? [name] : [];
    const data = parseObject(result);
    const target = name ? data[name] : data;
    if (!isObject(target) || Object.keys(target).length) continue;
    const span = spanOf(result, path);
    result = result.slice(0, span.open + 1) + blank + result.slice(span.close);
  }
  return { text: bom + result, removed, kept };
}
